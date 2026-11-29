"""Logique métier des paiements : répartition, ticket de tournoi, webhook, reversements."""

import logging
from collections.abc import Callable
from dataclasses import dataclass
from datetime import timedelta
from decimal import ROUND_DOWN, Decimal
from typing import Any

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.tournaments.models import Registration, Tournament
from apps.tournaments.services import TournamentError, register_player
from apps.tournaments.signals import registration_confirmed

from . import gateway
from .models import CURRENCY, Payment, RevenueSplitRule, SaleType, StripeEvent, Transfer
from .signals import payment_paid

logger = logging.getLogger(__name__)

# Délai pendant lequel un paiement sans session Stripe est considéré « en cours de création »
CHECKOUT_CREATION_GRACE = timedelta(minutes=1)


# --- Répartition ---------------------------------------------------------------
@dataclass(frozen=True)
class Split:
    """Montants en centimes (comme Stripe). La somme est toujours égale au total."""

    total: int
    platform: int
    venue: int
    coach: int


def _share(amount_cents: int, percent: Decimal) -> int:
    return int((Decimal(amount_cents) * percent / 100).to_integral_value(rounding=ROUND_DOWN))


def compute_split(amount_cents: int, sale_type: str) -> Split:
    """Répartit `amount_cents` selon la règle définie dans l'admin.

    Les parts du bar et du formateur sont arrondies au centime inférieur ;
    les centimes d'arrondi restent à la plateforme, pour que la somme tombe juste.
    """
    if amount_cents < 0:
        raise ValueError("Le montant ne peut pas être négatif")
    try:
        rule = RevenueSplitRule.objects.get(sale_type=sale_type)
    except RevenueSplitRule.DoesNotExist as exc:
        raise RevenueSplitRule.DoesNotExist(
            f"Aucune règle de répartition pour « {sale_type} » : à créer dans l'admin."
        ) from exc

    venue = _share(amount_cents, rule.venue_percent)
    coach = _share(amount_cents, rule.coach_percent) if sale_type == SaleType.COURSE else 0
    platform = amount_cents - venue - coach
    return Split(total=amount_cents, platform=platform, venue=venue, coach=coach)


# --- Erreurs et checkout -----------------------------------------------------------
class PaymentError(Exception):
    """Erreur métier affichée telle quelle à l'utilisateur."""

    status_code = 400


class PaymentConflict(PaymentError):
    status_code = 409


class PaymentUnavailable(PaymentError):
    status_code = 503


@dataclass(frozen=True)
class CheckoutStart:
    payment: Payment
    checkout_url: str
    created: bool  # False : on renvoie le checkout déjà ouvert


def _accepts_payment(tournament: Tournament) -> bool:
    """Inscriptions encore ouvertes (hors calcul des places, déjà réservées par l'inscription)."""
    deadline = tournament.registration_deadline or tournament.starts_at
    return tournament.status == Tournament.Status.PUBLISHED and timezone.now() < deadline


@transaction.atomic
def _reserve_ticket_payment(tournament: Tournament, user) -> tuple[Payment, bool]:
    """Réserve la place (inscription en attente de paiement) et prépare le paiement.

    Renvoie (paiement, réutilisé). Le verrou sur le tournoi sérialise les achats
    concurrents : la capacité ne peut pas être dépassée.
    """
    tournament = Tournament.objects.select_for_update().get(pk=tournament.pk)
    if tournament.ticket_price_cents <= 0:
        raise PaymentError("Ce tournoi est gratuit : inscris-toi directement, sans paiement.")

    registration = Registration.objects.filter(tournament=tournament, player=user).first()
    if registration and registration.status == Registration.Status.CONFIRMED:
        raise PaymentError("Tu es déjà inscrit à ce tournoi.")

    if registration and registration.status == Registration.Status.PENDING_PAYMENT:
        if not _accepts_payment(tournament):
            raise PaymentError("Les inscriptions à ce tournoi sont fermées.")
        pending = (
            Payment.objects.select_for_update()
            .filter(registration=registration, status=Payment.Status.PENDING)
            .first()
        )
        if pending:
            now = timezone.now()
            if pending.stripe_checkout_url and pending.checkout_expires_at:
                if pending.checkout_expires_at > now:
                    return pending, True
            elif pending.created_at > now - CHECKOUT_CREATION_GRACE:
                raise PaymentConflict("Un paiement est déjà en cours de création, réessaie.")
            # Session expirée (ou jamais créée) : Stripe ne l'encaissera plus, on la remplace
            pending.status = Payment.Status.EXPIRED
            pending.save(update_fields=["status", "updated_at"])
    else:
        try:
            registration = register_player(
                tournament, user, payment_method=Registration.PaymentMethod.CARD
            )
        except TournamentError as exc:
            raise PaymentError(str(exc)) from exc

    payment = create_pending_payment(
        user,
        sale_type=SaleType.TOURNAMENT_TICKET,
        amount_cents=tournament.ticket_price_cents,
        tournament=tournament,
        registration=registration,
    )
    return payment, False


def open_checkout(payment: Payment, *, product_name: str, return_path: str) -> CheckoutStart:
    """Crée la session Stripe Checkout d'un paiement déjà enregistré (statut « en attente »).

    Appel externe hors transaction : on ne garde aucun verrou pendant l'appel à Stripe.
    """
    page = f"{settings.FRONTEND_URL.rstrip('/')}/{return_path.lstrip('/')}"
    try:
        session = gateway.create_checkout_session(
            payment_id=payment.pk,
            sale_type=payment.sale_type,
            amount_cents=payment.amount_cents,
            currency=payment.currency,
            product_name=product_name,
            success_url=f"{page}?paiement=ok",
            cancel_url=f"{page}?paiement=annule",
            customer_email=payment.user.email if payment.user else "",
        )
    except gateway.PaymentGatewayError as exc:
        logger.warning("Création du checkout impossible (paiement %s) : %s", payment.pk, exc)
        with transaction.atomic():
            updated = Payment.objects.filter(pk=payment.pk, status=Payment.Status.PENDING).update(
                status=Payment.Status.FAILED, updated_at=timezone.now()
            )
            if updated:
                _release_registration(payment)
        raise PaymentUnavailable(
            "Le paiement est momentanément indisponible. Réessaie dans quelques instants."
        ) from exc

    payment.stripe_checkout_session_id = session.id
    payment.stripe_checkout_url = session.url
    payment.checkout_expires_at = session.expires_at
    payment.save(
        update_fields=[
            "stripe_checkout_session_id",
            "stripe_checkout_url",
            "checkout_expires_at",
            "updated_at",
        ]
    )
    return CheckoutStart(payment=payment, checkout_url=session.url, created=True)


def create_pending_payment(
    user, *, sale_type: str, amount_cents: int, has_venue: bool = True, **links
) -> Payment:
    """Enregistre un paiement « en attente » avec sa répartition figée.

    Sans bar rattaché (`has_venue=False`), la part « bar » revient à la plateforme.
    """
    split = compute_split(amount_cents, sale_type)
    platform, venue = split.platform, split.venue
    if not has_venue:
        platform, venue = platform + venue, 0
    return Payment.objects.create(
        user=user,
        sale_type=sale_type,
        amount_cents=amount_cents,
        currency=CURRENCY,
        platform_amount_cents=platform,
        venue_amount_cents=venue,
        coach_amount_cents=split.coach,
        **links,
    )


def start_tournament_ticket_checkout(tournament: Tournament, user) -> CheckoutStart:
    """Achat d'un ticket à l'unité pour un tournoi : renvoie l'URL Stripe Checkout."""
    payment, reused = _reserve_ticket_payment(tournament, user)
    if reused:
        return CheckoutStart(
            payment=payment, checkout_url=payment.stripe_checkout_url, created=False
        )
    return open_checkout(
        payment,
        product_name=f"Ticket — {tournament.title}",
        return_path=f"tournois/{tournament.slug}",
    )


# --- Webhook Stripe --------------------------------------------------------------
def process_stripe_event(event: dict[str, Any]) -> bool:
    """Traite un événement (signature déjà vérifiée). Renvoie False s'il était déjà traité.

    L'enregistrement de l'événement et ses effets sont dans la même transaction :
    en cas d'erreur, tout est annulé et Stripe pourra renvoyer l'événement.
    """
    handlers = [h for h in [_HANDLERS.get(event["type"])] if h]
    handlers += _EXTRA_HANDLERS.get(event["type"], [])
    with transaction.atomic():
        try:
            with transaction.atomic():
                StripeEvent.objects.create(event_id=event["id"], type=event["type"])
        except IntegrityError:
            return False
        for handler in handlers:
            handler(event["data"]["object"])
    return True


EventHandler = Callable[[dict[str, Any]], None]
_EXTRA_HANDLERS: dict[str, list[EventHandler]] = {}


def register_event_handler(event_type: str, handler: EventHandler) -> None:
    """Permet à un autre module (ex. abonnements) de traiter des événements Stripe."""
    handlers = _EXTRA_HANDLERS.setdefault(event_type, [])
    if handler not in handlers:
        handlers.append(handler)


def _payment_id(session: dict[str, Any]) -> int | None:
    raw = (session.get("metadata") or {}).get("payment_id")
    try:
        return int(raw)
    except (TypeError, ValueError):
        return None


def _lock_session_payment(session: dict[str, Any]) -> Payment | None:
    """Verrouille le tournoi puis le paiement (même ordre que l'achat : pas d'interblocage)."""
    payment_id = _payment_id(session)
    row = (
        Payment.objects.filter(pk=payment_id).values_list("pk", "tournament_id").first()
        if payment_id
        else None
    )
    if row is None:
        if session.get("mode") != "subscription":
            logger.warning("Session Stripe %s sans paiement ChessBar connu.", session.get("id"))
        return None
    if row[1] is not None:
        Tournament.objects.select_for_update().filter(pk=row[1]).first()
    payment = Payment.objects.select_for_update().get(pk=payment_id)
    if payment.stripe_checkout_session_id and payment.stripe_checkout_session_id != session.get(
        "id"
    ):
        _flag(payment, "Session Stripe différente de celle du paiement.")
        return None
    return payment


def _flag(payment: Payment, reason: str) -> None:
    """Paiement reçu mais non honoré automatiquement : un admin doit trancher."""
    logger.error("Paiement %s à vérifier : %s", payment.pk, reason)
    payment.status = Payment.Status.NEEDS_REVIEW
    payment.review_reason = reason[:255]
    payment.save()


def _release_registration(payment: Payment) -> None:
    """Libère la place réservée si l'inscription attendait encore ce paiement."""
    if payment.registration_id:
        Registration.objects.filter(
            pk=payment.registration_id, status=Registration.Status.PENDING_PAYMENT
        ).update(status=Registration.Status.CANCELLED)


def _on_session_completed(session: dict[str, Any]) -> None:
    if session.get("mode") == "subscription":
        return  # traité par le module des abonnements
    # Moyen de paiement différé : on attend « async_payment_succeeded »
    if session.get("payment_status") == "paid":
        _fulfill(session)


def _fulfill(session: dict[str, Any]) -> None:
    payment = _lock_session_payment(session)
    if payment is None or payment.status in {Payment.Status.PAID, Payment.Status.NEEDS_REVIEW}:
        return  # inconnu ou déjà traité via un autre événement de la même session

    payment.stripe_payment_intent_id = session.get("payment_intent") or ""
    payment.paid_at = timezone.now()

    # Rapprochement : Stripe doit avoir encaissé exactement ce qui était prévu
    if session.get("amount_total") != payment.amount_cents:
        _flag(payment, f"Montant encaissé {session.get('amount_total')} ≠ {payment.amount_cents}.")
        return
    if str(session.get("currency") or "").lower() != payment.currency:
        _flag(payment, f"Devise encaissée « {session.get('currency')} » ≠ « {payment.currency} ».")
        return
    if payment.status != Payment.Status.PENDING:
        _flag(payment, f"Encaissement reçu sur un paiement « {payment.get_status_display()} ».")
        return

    fulfiller = _FULFILLERS.get(payment.sale_type)
    if fulfiller:
        try:
            fulfiller(payment)
        except FulfillmentRejected as exc:
            _flag(payment, str(exc))
            return
    payment.status = Payment.Status.PAID
    payment.save()
    _create_transfers(payment)
    payment_paid.send(sender=Payment, payment=payment)


class FulfillmentRejected(Exception):
    """L'achat ne peut plus être honoré (ex. inscription annulée) : à vérifier par un admin."""


def _fulfill_tournament_ticket(payment: Payment) -> None:
    registration = (
        Registration.objects.select_for_update().filter(pk=payment.registration_id).first()
    )
    if registration is None or registration.status != Registration.Status.PENDING_PAYMENT:
        raise FulfillmentRejected("L'inscription n'attend plus ce paiement (annulée ou supprimée).")
    tournament = payment.tournament
    if tournament.status != Tournament.Status.PUBLISHED:
        raise FulfillmentRejected(
            f"Tournoi « {tournament.get_status_display()} » au moment du paiement."
        )
    registration.status = Registration.Status.CONFIRMED
    registration.payment_method = Registration.PaymentMethod.CARD
    registration.save(update_fields=["status", "payment_method"])
    registration_confirmed.send(sender=Registration, registration=registration)


_FULFILLERS: dict[str, Callable[[Payment], None]] = {
    SaleType.TOURNAMENT_TICKET: _fulfill_tournament_ticket,
}


def register_fulfiller(sale_type: str, fulfiller: Callable[[Payment], None]) -> None:
    """Un module (ex. académie) honore ses ventes ; FulfillmentRejected si impossible."""
    _FULFILLERS[sale_type] = fulfiller


def _on_session_closed(final_status: str) -> Callable[[dict[str, Any]], None]:
    def handler(session: dict[str, Any]) -> None:
        payment = _lock_session_payment(session)
        if payment is None or payment.status != Payment.Status.PENDING:
            return
        payment.status = final_status
        payment.save(update_fields=["status", "updated_at"])
        _release_registration(payment)

    return handler


_HANDLERS: dict[str, Callable[[dict[str, Any]], None]] = {
    "checkout.session.completed": _on_session_completed,
    "checkout.session.async_payment_succeeded": _fulfill,
    "checkout.session.async_payment_failed": _on_session_closed(Payment.Status.FAILED),
    "checkout.session.expired": _on_session_closed(Payment.Status.EXPIRED),
}


def flag_refund_after_unregister(registration, tournament_cancelled: bool = False) -> None:
    payment = (
        Payment.objects.select_for_update()
        .filter(registration=registration, status=Payment.Status.PAID)
        .first()
    )
    if payment:
        _flag(
            payment,
            "Tournoi annulé : remboursement dû au joueur."
            if tournament_cancelled
            else "Désinscription après paiement : remboursement à décider.",
        )


def record_paid_invoice(user, *, sale_type: str, amount_cents: int, invoice_id: str, **links):
    """Facture d'abonnement payée : enregistre l'encaissement (une seule fois par facture)."""
    existing = Payment.objects.filter(stripe_invoice_id=invoice_id).first()
    if existing or amount_cents <= 0:
        return existing
    payment = create_pending_payment(
        user, sale_type=sale_type, amount_cents=amount_cents, stripe_invoice_id=invoice_id, **links
    )
    payment.status = Payment.Status.PAID
    payment.paid_at = timezone.now()
    payment.save(update_fields=["status", "paid_at", "updated_at"])
    payment_paid.send(sender=Payment, payment=payment)
    return payment


# --- Reversements Stripe Connect -------------------------------------------------
def _recipients(payment: Payment) -> list[tuple[str, object, int]]:
    """Bénéficiaires d'un paiement : (rôle, utilisateur, montant). La plateforme garde le reste."""
    venue = None
    if payment.tournament_id:
        venue = payment.tournament.venue
    elif payment.course_id and payment.course.venue_id:
        venue = payment.course.venue
    result = []
    if venue and payment.venue_amount_cents > 0:
        result.append((Transfer.Beneficiary.VENUE, venue.owner, payment.venue_amount_cents))
    if payment.course_id and payment.coach_amount_cents > 0:
        result.append(
            (Transfer.Beneficiary.COACH, payment.course.coach, payment.coach_amount_cents)
        )
    return result


def _create_transfers(payment: Payment) -> None:
    """Crée les reversements (bar, formateur) ; envoyés après validation de la transaction."""
    for beneficiary, recipient, amount in _recipients(payment):
        create_transfer(payment, beneficiary=beneficiary, recipient=recipient, amount_cents=amount)


def create_transfer(
    payment: Payment, *, beneficiary: str, recipient, amount_cents: int, registration=None
) -> Transfer | None:
    """Enregistre un reversement (une seule fois) et l'envoie après la transaction.

    `registration` : ticket de pack utilisé, un reversement par inscription. Renvoie None
    si le montant est nul ou si le reversement existe déjà (idempotent)."""
    if amount_cents <= 0:
        return None
    lookup = {"registration": registration} if registration else {"payment": payment}
    if Transfer.objects.filter(beneficiary=beneficiary, **lookup).exists():
        return None
    transfer = Transfer.objects.create(
        payment=payment,
        registration=registration,
        beneficiary=beneficiary,
        recipient=recipient,
        amount_cents=amount_cents,
        currency=payment.currency,
        status=(
            Transfer.Status.PENDING
            if recipient.can_receive_payouts
            else Transfer.Status.AWAITING_ONBOARDING
        ),
    )
    if transfer.status == Transfer.Status.PENDING:
        transaction.on_commit(lambda pk=transfer.pk: execute_transfer(pk))
    return transfer


def execute_transfer(transfer_id: int) -> Transfer:
    """Envoie un reversement à Stripe. Sans effet s'il est déjà envoyé (idempotent)."""
    with transaction.atomic():
        transfer = (
            Transfer.objects.select_for_update()
            .select_related("payment", "recipient")
            .get(pk=transfer_id)
        )
        if transfer.status == Transfer.Status.SENT:
            return transfer
        if not transfer.recipient.can_receive_payouts:
            transfer.status = Transfer.Status.AWAITING_ONBOARDING
            transfer.save(update_fields=["status", "updated_at"])
            return transfer
        try:
            charge_id = gateway.get_charge_id(transfer.payment.stripe_payment_intent_id)
            transfer.stripe_transfer_id = gateway.create_transfer(
                transfer_id=transfer.pk,
                payment_id=transfer.payment_id,
                amount_cents=transfer.amount_cents,
                currency=transfer.currency,
                destination=transfer.recipient.stripe_account_id,
                source_transaction=charge_id,
            )
        except gateway.PaymentGatewayError as exc:
            logger.warning("Reversement %s en échec : %s", transfer.pk, exc)
            transfer.status = Transfer.Status.FAILED
            transfer.failure_message = str(exc)[:255]
            transfer.save(update_fields=["status", "failure_message", "updated_at"])
            return transfer
        transfer.status = Transfer.Status.SENT
        transfer.failure_message = ""
        transfer.sent_at = timezone.now()
        transfer.save()
        return transfer


def retry_transfers(transfers) -> int:
    """Relance les reversements en attente ou en échec. Renvoie le nombre envoyés."""
    retriable = {
        Transfer.Status.AWAITING_ONBOARDING,
        Transfer.Status.FAILED,
        Transfer.Status.PENDING,
    }
    sent = 0
    for pk in transfers.filter(status__in=retriable).values_list("pk", flat=True):
        if execute_transfer(pk).status == Transfer.Status.SENT:
            sent += 1
    return sent


# --- Onboarding Stripe Connect -----------------------------------------------------
PAYOUT_ROLES = {"venue_owner", "coach"}


def start_connect_onboarding(user) -> str:
    """Crée (une seule fois) le compte Connect Express et renvoie le lien d'onboarding."""
    if user.role not in PAYOUT_ROLES:
        raise PaymentError(
            "Seuls les bars partenaires et les formateurs reçoivent des reversements."
        )
    try:
        if not user.stripe_account_id:
            user.stripe_account_id = gateway.create_express_account(
                user_id=user.pk, email=user.email
            )
            user.save(update_fields=["stripe_account_id"])
        base = f"{settings.FRONTEND_URL.rstrip('/')}/espace/paiements"
        return gateway.create_onboarding_link(
            account_id=user.stripe_account_id,
            refresh_url=f"{base}?onboarding=relancer",
            return_url=f"{base}?onboarding=termine",
        )
    except gateway.PaymentGatewayError as exc:
        logger.warning("Onboarding Connect impossible (utilisateur %s) : %s", user.pk, exc)
        raise PaymentUnavailable(
            "Stripe est momentanément indisponible. Réessaie dans quelques instants."
        ) from exc


def _on_account_updated(account: dict[str, Any]) -> None:
    from apps.accounts.models import User

    user = User.objects.select_for_update().filter(stripe_account_id=account.get("id")).first()
    if user is None:
        logger.warning("Compte Connect %s inconnu.", account.get("id"))
        return
    enabled = gateway.payouts_enabled(account)
    if user.stripe_payouts_enabled != enabled:
        user.stripe_payouts_enabled = enabled
        user.save(update_fields=["stripe_payouts_enabled"])
    if enabled:
        waiting = Transfer.objects.filter(
            recipient=user, status=Transfer.Status.AWAITING_ONBOARDING
        )
        pks = list(waiting.values_list("pk", flat=True))
        transaction.on_commit(lambda: retry_transfers(Transfer.objects.filter(pk__in=pks)))


_HANDLERS["account.updated"] = _on_account_updated


# --- Remboursements et litiges ---------------------------------------------------------
class RefundError(PaymentError):
    """Remboursement impossible (message affiché à l'admin)."""


# Annulation de ce qui a été fourni (inscription, accès au cours, tickets) par type de vente.
_REVOKERS: dict[str, Callable[[Payment], None]] = {}


def register_revoker(sale_type: str, revoker: Callable[[Payment], None]) -> None:
    """Un module retire ce qu'il a fourni ; lever RefundError si c'est impossible."""
    _REVOKERS[sale_type] = revoker


def _revoke_tournament_ticket(payment: Payment) -> None:
    registration = (
        Registration.objects.select_for_update().filter(pk=payment.registration_id).first()
    )
    if registration and registration.status != Registration.Status.CANCELLED:
        registration.status = Registration.Status.CANCELLED
        registration.save(update_fields=["status"])


_REVOKERS[SaleType.TOURNAMENT_TICKET] = _revoke_tournament_ticket


def refund_payment(payment: Payment, *, refund_at_stripe: bool = True) -> Payment:
    """Rembourse un paiement : retire la commande, reprend les reversements, rembourse.

    `refund_at_stripe=False` : le remboursement a déjà été fait dans Stripe (webhook).
    Chaque appel Stripe a sa clé d'idempotence : en cas d'échec, l'action peut être relancée.
    """
    with transaction.atomic():
        payment = Payment.objects.select_for_update().get(pk=payment.pk)
        if payment.status == Payment.Status.REFUNDED:
            return payment
        if payment.status not in {Payment.Status.PAID, Payment.Status.NEEDS_REVIEW}:
            raise RefundError("Seul un paiement encaissé peut être remboursé.")
        if refund_at_stripe and not payment.stripe_payment_intent_id:
            raise RefundError(
                "Remboursement à faire depuis le tableau de bord Stripe (facture d'abonnement)."
            )
        revoker = _REVOKERS.get(payment.sale_type)
        if revoker:  # chaque module vérifie lui-même ce qui a réellement été fourni
            revoker(payment)
        try:
            for transfer in payment.transfers.select_for_update().exclude(
                status=Transfer.Status.REVERSED
            ):
                if transfer.status == Transfer.Status.SENT:
                    gateway.reverse_transfer(
                        transfer_id=transfer.pk, stripe_transfer_id=transfer.stripe_transfer_id
                    )
                transfer.status = Transfer.Status.REVERSED
                transfer.save(update_fields=["status", "updated_at"])
            if refund_at_stripe:
                payment.stripe_refund_id = gateway.create_refund(
                    payment_id=payment.pk, payment_intent_id=payment.stripe_payment_intent_id
                )
        except gateway.PaymentGatewayError as exc:
            raise RefundError(f"Stripe a refusé l'opération ({exc}). Réessaie plus tard.") from exc
        payment.status = Payment.Status.REFUNDED
        payment.refunded_at = timezone.now()
        payment.save()
        return payment


def _payment_for_intent(obj: dict[str, Any]) -> Payment | None:
    intent = obj.get("payment_intent")
    return Payment.objects.filter(stripe_payment_intent_id=intent).first() if intent else None


def _on_charge_refunded(charge: dict[str, Any]) -> None:
    payment = _payment_for_intent(charge)
    if payment is None or payment.status == Payment.Status.REFUNDED:
        return
    if charge.get("amount_refunded") != charge.get("amount"):
        _flag(payment, "Remboursement partiel fait dans Stripe : à régulariser à la main.")
        return
    try:
        refund_payment(payment, refund_at_stripe=False)
    except RefundError as exc:
        _flag(payment, f"Remboursé dans Stripe mais non régularisé : {exc}")


def _on_dispute_created(dispute: dict[str, Any]) -> None:
    payment = _payment_for_intent(dispute)
    if payment:
        logger.error("Litige sur le paiement %s", payment.pk)
        payment.disputed = True
        payment.review_reason = f"Litige bancaire ({dispute.get('reason', 'motif inconnu')})."
        payment.save(update_fields=["disputed", "review_reason", "updated_at"])


_HANDLERS["charge.refunded"] = _on_charge_refunded
_HANDLERS["charge.dispute.created"] = _on_dispute_created
