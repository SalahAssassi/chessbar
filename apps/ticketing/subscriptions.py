"""Abonnements (Stripe Billing) : souscription, webhooks, quota mensuel, résiliation, cadeaux.

Règles (voir DECISIONS D10/D11) :
- l'accès démarre au paiement ; le 1er paiement est au prorata jusqu'au 1er du mois suivant,
  puis l'abonnement se renouvelle le 1er du mois ;
- N tournois inclus par mois civil (mois du tournoi), 4 par défaut.
"""

import logging
from datetime import UTC, datetime
from typing import Any
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from apps.accounts.models import User
from apps.payments import gateway
from apps.payments import services as payments
from apps.payments.models import SaleType
from apps.tournaments.models import Registration, Tournament
from apps.tournaments.services import TournamentError, register_player

from .models import Subscription, SubscriptionPlan
from .signals import subscription_ended

logger = logging.getLogger(__name__)
LOCAL_TZ = ZoneInfo(settings.TIME_ZONE)
USABLE = (Subscription.Status.ACTIVE,)


class SubscriptionError(Exception):
    """Erreur métier affichée telle quelle à l'utilisateur."""

    status_code = 400


# --- Calendrier ------------------------------------------------------------------
def month_start(moment: datetime, add_months: int = 0) -> datetime:
    """1er du mois (heure de Paris) de `moment`, décalé de `add_months` mois."""
    local = moment.astimezone(LOCAL_TZ)
    index = local.year * 12 + local.month - 1 + add_months
    return datetime(index // 12, index % 12 + 1, 1, tzinfo=LOCAL_TZ)


def current_subscription(user) -> Subscription | None:
    not_over = Q(current_period_end__isnull=True) | Q(current_period_end__gt=timezone.now())
    return (
        Subscription.objects.filter(not_over, user=user, status__in=USABLE)
        .select_related("plan")
        .order_by("-current_period_end")
        .first()
    )


# --- Souscription ------------------------------------------------------------------
def ensure_customer(user) -> str:
    if not user.stripe_customer_id:
        user.stripe_customer_id = gateway.create_customer(
            user_id=user.pk, email=user.email, name=user.get_full_name()
        )
        user.save(update_fields=["stripe_customer_id"])
    return user.stripe_customer_id


def start_subscription_checkout(plan: SubscriptionPlan, user) -> str:
    if not plan.is_active:
        raise SubscriptionError("Cette formule n'est plus proposée.")
    if current_subscription(user):
        raise SubscriptionError("Tu as déjà un abonnement actif.")
    page = f"{settings.FRONTEND_URL.rstrip('/')}/espace/abonnement"
    try:
        session = gateway.create_subscription_checkout(
            customer_id=ensure_customer(user),
            plan_id=plan.pk,
            user_id=user.pk,
            product_name=f"Abonnement ChessBar — {plan.name}",
            amount_cents=plan.price_cents,
            currency="eur",
            interval_months=plan.months,
            billing_cycle_anchor=month_start(timezone.now(), add_months=1),
            success_url=f"{page}?paiement=ok",
            cancel_url=f"{page}?paiement=annule",
        )
    except gateway.PaymentGatewayError as exc:
        logger.warning("Checkout abonnement impossible (utilisateur %s) : %s", user.pk, exc)
        raise payments.PaymentUnavailable(
            "Le paiement est momentanément indisponible. Réessaie dans quelques instants."
        ) from exc
    return session.url


def set_auto_renew(user, renew: bool) -> Subscription:
    subscription = current_subscription(user)
    if subscription is None or not subscription.stripe_subscription_id:
        raise SubscriptionError("Aucun abonnement renouvelable en cours.")
    try:
        gateway.set_cancel_at_period_end(subscription.stripe_subscription_id, not renew)
    except gateway.PaymentGatewayError as exc:
        raise payments.PaymentUnavailable(
            "Stripe est momentanément indisponible. Réessaie dans quelques instants."
        ) from exc
    # L'état définitif arrivera par le webhook customer.subscription.updated
    subscription.cancel_at_period_end = not renew
    subscription.save(update_fields=["cancel_at_period_end", "updated_at"])
    return subscription


# --- Webhooks Stripe ----------------------------------------------------------------
def _ts(value) -> datetime | None:
    return datetime.fromtimestamp(value, tz=UTC) if value else None


def _owner_and_plan(metadata: dict, customer_id: str | None):
    user = None
    if metadata.get("user_id"):
        user = User.objects.filter(pk=metadata["user_id"]).first()
    if user is None and customer_id:
        user = User.objects.filter(stripe_customer_id=customer_id).first()
    plan = SubscriptionPlan.objects.filter(pk=metadata.get("plan_id") or 0).first()
    return user, plan


def _upsert(stripe_id: str, metadata: dict, customer_id: str | None) -> Subscription | None:
    subscription = (
        Subscription.objects.select_for_update().filter(stripe_subscription_id=stripe_id).first()
    )
    if subscription:
        return subscription
    user, plan = _owner_and_plan(metadata, customer_id)
    if user is None or plan is None:
        logger.error("Abonnement Stripe %s sans joueur ou formule ChessBar.", stripe_id)
        return None
    return Subscription.objects.create(user=user, plan=plan, stripe_subscription_id=stripe_id)


_STATUS_MAP = {
    "active": Subscription.Status.ACTIVE,
    "trialing": Subscription.Status.ACTIVE,
    "past_due": Subscription.Status.PAST_DUE,
    "unpaid": Subscription.Status.PAST_DUE,
    "incomplete": Subscription.Status.INCOMPLETE,
    "canceled": Subscription.Status.CANCELED,
    "incomplete_expired": Subscription.Status.CANCELED,
}


def on_subscription_changed(obj: dict[str, Any]) -> None:
    """customer.subscription.created / updated / deleted."""
    subscription = _upsert(obj["id"], obj.get("metadata") or {}, obj.get("customer"))
    if subscription is None:
        return
    items = (obj.get("items") or {}).get("data") or [{}]
    start = obj.get("current_period_start") or items[0].get("current_period_start")
    end = obj.get("current_period_end") or items[0].get("current_period_end")
    was_canceled = subscription.status == Subscription.Status.CANCELED
    subscription.status = _STATUS_MAP.get(obj.get("status"), Subscription.Status.PAST_DUE)
    subscription.cancel_at_period_end = bool(obj.get("cancel_at_period_end"))
    subscription.current_period_start = _ts(start) or subscription.current_period_start
    subscription.current_period_end = _ts(end) or subscription.current_period_end
    subscription.save()
    if subscription.status == Subscription.Status.CANCELED and not was_canceled:
        subscription_ended.send(sender=Subscription, subscription=subscription)


def on_checkout_completed(session: dict[str, Any]) -> None:
    if session.get("mode") != "subscription" or not session.get("subscription"):
        return
    _upsert(session["subscription"], session.get("metadata") or {}, session.get("customer"))
    customer = session.get("customer")
    user_id = (session.get("metadata") or {}).get("user_id")
    if customer and user_id:
        User.objects.filter(pk=user_id, stripe_customer_id="").update(stripe_customer_id=customer)


def _invoice_subscription(invoice: dict[str, Any]) -> tuple[str | None, dict]:
    details = ((invoice.get("parent") or {}).get("subscription_details")) or {}
    stripe_id = details.get("subscription") or invoice.get("subscription")
    return stripe_id, details.get("metadata") or invoice.get("subscription_details", {}).get(
        "metadata", {}
    )


def on_invoice_paid(invoice: dict[str, Any]) -> None:
    stripe_id, metadata = _invoice_subscription(invoice)
    if not stripe_id:
        return
    subscription = _upsert(stripe_id, metadata, invoice.get("customer"))
    if subscription is None:
        return
    lines = (invoice.get("lines") or {}).get("data") or []
    period = lines[-1].get("period", {}) if lines else {}
    subscription.status = Subscription.Status.ACTIVE
    subscription.current_period_start = (
        _ts(period.get("start")) or subscription.current_period_start
    )
    subscription.current_period_end = _ts(period.get("end")) or subscription.current_period_end
    subscription.save()
    payments.record_paid_invoice(
        subscription.user,
        sale_type=SaleType.SUBSCRIPTION,
        amount_cents=invoice.get("amount_paid") or 0,
        invoice_id=invoice["id"],
        subscription=subscription,
    )


def connect_webhooks() -> None:
    payments.register_event_handler("checkout.session.completed", on_checkout_completed)
    payments.register_event_handler("invoice.paid", on_invoice_paid)
    for event in ("created", "updated", "deleted"):
        payments.register_event_handler(f"customer.subscription.{event}", on_subscription_changed)


# --- Utilisation : tournois inclus -----------------------------------------------------
def used_this_month(user, moment: datetime) -> int:
    return Registration.objects.filter(
        player=user,
        payment_method=Registration.PaymentMethod.SUBSCRIPTION,
        status=Registration.Status.CONFIRMED,
        tournament__starts_at__gte=month_start(moment),
        tournament__starts_at__lt=month_start(moment, add_months=1),
    ).count()


@transaction.atomic
def register_with_subscription(tournament: Tournament, user) -> Registration:
    subscription = current_subscription(user)
    if subscription is None:
        raise SubscriptionError("Tu n'as pas d'abonnement actif.")
    subscription = Subscription.objects.select_for_update().get(pk=subscription.pk)
    end = subscription.current_period_end
    if end and tournament.starts_at >= end and not subscription.renews:
        raise SubscriptionError("Ce tournoi a lieu après la fin de ton abonnement.")
    quota = subscription.plan.tournaments_per_month
    if used_this_month(user, tournament.starts_at) >= quota:
        raise SubscriptionError(
            f"Tu as déjà utilisé tes {quota} tournois inclus ce mois-ci : "
            "utilise un ticket ou paie par carte."
        )
    try:
        return register_player(
            tournament, user, payment_method=Registration.PaymentMethod.SUBSCRIPTION
        )
    except TournamentError as exc:
        raise SubscriptionError(str(exc)) from exc


# --- Abonnements offerts (admin) ---------------------------------------------------------
def gift_subscription(user, plan: SubscriptionPlan, months: int, note: str = "") -> Subscription:
    """Offert jusqu'à la fin du mois courant + (months - 1) mois, sans paiement."""
    if months <= 0:
        raise SubscriptionError("La durée offerte doit être d'au moins un mois.")
    now = timezone.now()
    return Subscription.objects.create(
        user=user,
        plan=plan,
        status=Subscription.Status.ACTIVE,
        is_gift=True,
        current_period_start=now,
        current_period_end=month_start(now, add_months=months),
        note=note[:255],
    )


def expire_gift_subscriptions() -> int:
    """Termine les abonnements offerts arrivés à échéance (Stripe gère les siens)."""
    expired = 0
    due = Subscription.objects.filter(
        is_gift=True, status=Subscription.Status.ACTIVE, current_period_end__lte=timezone.now()
    )
    for subscription in due:
        subscription.status = Subscription.Status.CANCELED
        subscription.save(update_fields=["status", "updated_at"])
        subscription_ended.send(sender=Subscription, subscription=subscription)
        expired += 1
    return expired
