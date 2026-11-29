"""Envoi des notifications : boîte de réception, email et push (idempotents)."""

import logging
from datetime import timedelta
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core import signing
from django.core.mail import send_mail
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from apps.tournaments.models import Registration, Tournament

from . import push
from .models import Campaign, DeviceToken, Notification

logger = logging.getLogger(__name__)
LOCAL_TZ = ZoneInfo(settings.TIME_ZONE)
UNSUBSCRIBE_SALT = "notifications.unsubscribe"
REMINDER_WINDOW = timedelta(hours=24)


def _absolute(path: str) -> str:
    if not path or path.startswith("http"):
        return path
    return f"{settings.FRONTEND_URL.rstrip('/')}/{path.lstrip('/')}"


def _when(moment) -> str:
    return moment.astimezone(LOCAL_TZ).strftime("%d/%m/%Y à %Hh%M")


# --- Création -----------------------------------------------------------------------
def notify(
    user,
    *,
    kind: str,
    title: str,
    body: str,
    url: str = "",
    dedupe_key: str | None = None,
    email_too: bool = True,
    push_too: bool = True,
):
    """Crée la notification puis programme l'email et le push après la transaction.

    Renvoie None si un message avec la même `dedupe_key` existe déjà (déjà envoyé)."""
    if not user.is_active:
        return None
    try:
        with transaction.atomic():
            notification = Notification.objects.create(
                user=user, kind=kind, title=title, body=body, url=url, dedupe_key=dedupe_key
            )
    except IntegrityError:
        return None
    from .tasks import deliver

    transaction.on_commit(lambda: deliver.delay(notification.pk, email_too, push_too))
    return notification


def deliver(notification_id: int, email_too: bool = True, push_too: bool = True) -> None:
    notification = Notification.objects.select_related("user").get(pk=notification_id)
    user = notification.user
    if email_too and notification.emailed_at is None:
        footer = ""
        if notification.kind == Notification.Kind.CAMPAIGN:
            footer = (
                "\n\nTu reçois ce message car tu as accepté les actualités ChessBar."
                f"\nSe désinscrire : {unsubscribe_url(user)}"
            )
        link = f"\n\n{_absolute(notification.url)}" if notification.url else ""
        send_mail(
            subject=f"ChessBar — {notification.title}",
            message=f"Bonjour {user.first_name or ''},\n\n{notification.body}{link}{footer}",
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[user.email],
        )
        Notification.objects.filter(pk=notification.pk).update(emailed_at=timezone.now())
    if push_too and notification.pushed_at is None and push.is_configured():
        sent = False
        for device in DeviceToken.objects.filter(user=user):
            try:
                push.send(
                    device.token,
                    title=notification.title,
                    body=notification.body,
                    url=_absolute(notification.url),
                )
                sent = True
            except push.InvalidDeviceToken:
                device.delete()
            except push.PushUnavailable as exc:
                logger.warning("Push impossible (notification %s) : %s", notification.pk, exc)
                break
        if sent:
            Notification.objects.filter(pk=notification.pk).update(pushed_at=timezone.now())


# --- Messages métier -------------------------------------------------------------------
def registration_confirmed(registration: Registration) -> None:
    t = registration.tournament
    notify(
        registration.player,
        kind=Notification.Kind.REGISTRATION,
        title="Inscription confirmée",
        body=(
            f"Ta place pour « {t.title} » est confirmée : rendez-vous le {_when(t.starts_at)} "
            f"au {t.venue.name}, {t.venue.address}, {t.venue.city}."
        ),
        url=f"tournois/{t.slug}",
    )


CANCELLATION_OUTCOME = {
    Registration.PaymentMethod.TICKET: "Ton ticket a été rendu à ton solde.",
    Registration.PaymentMethod.SUBSCRIPTION: "Ce tournoi ne compte plus dans ton abonnement.",
    Registration.PaymentMethod.CARD: "Ton paiement va être remboursé sur ta carte.",
}


def tournament_cancelled(registration: Registration, previous_status: str) -> None:
    if previous_status != Registration.Status.CONFIRMED:
        return  # paiement jamais abouti : rien à annoncer
    t = registration.tournament
    outcome = CANCELLATION_OUTCOME.get(registration.payment_method, "")
    notify(
        registration.player,
        kind=Notification.Kind.TOURNAMENT_CANCELLED,
        title=f"Tournoi annulé : {t.title}",
        body=f"Le tournoi du {_when(t.starts_at)} au {t.venue.name} est annulé. {outcome}".strip(),
        url="tournois",
        dedupe_key=f"tournament-cancelled:{registration.pk}",
    )


def send_reminders() -> int:
    """Rappel unique aux inscrits des tournois qui commencent dans les 24 heures."""
    now = timezone.now()
    registrations = Registration.objects.filter(
        status=Registration.Status.CONFIRMED,
        tournament__status=Tournament.Status.PUBLISHED,
        tournament__starts_at__gt=now,
        tournament__starts_at__lte=now + REMINDER_WINDOW,
    ).select_related("player", "tournament__venue")
    sent = 0
    for registration in registrations:
        t = registration.tournament
        created = notify(
            registration.player,
            kind=Notification.Kind.REMINDER,
            title=f"C'est bientôt : {t.title}",
            body=f"Rappel : ton tournoi commence le {_when(t.starts_at)} au {t.venue.name}.",
            url=f"tournois/{t.slug}",
            dedupe_key=f"reminder:{registration.pk}",
        )
        sent += created is not None
    return sent


def subscription_ended(subscription) -> None:
    notify(
        subscription.user,
        kind=Notification.Kind.SUBSCRIPTION_ENDED,
        title="Ton abonnement est terminé",
        body=(
            f"Ton abonnement « {subscription.plan.name} » a pris fin. "
            "Réabonne-toi pour continuer à jouer tes tournois inclus."
        ),
        url="espace/abonnement",
        dedupe_key=f"subscription-ended:{subscription.pk}",
    )


# --- Campagnes -----------------------------------------------------------------------------
def campaign_audience(campaign: Campaign):
    from apps.accounts.models import User

    audience = User.objects.filter(is_active=True, marketing_opt_in=True)
    if campaign.city:
        audience = audience.filter(city__iexact=campaign.city)
    return audience


def send_campaign(campaign_id: int) -> int:
    with transaction.atomic():
        campaign = Campaign.objects.select_for_update().get(pk=campaign_id)
        if campaign.status in {Campaign.Status.SENDING, Campaign.Status.SENT}:
            return 0
        campaign.status = Campaign.Status.SENDING
        campaign.save(update_fields=["status"])
    count = 0
    for user in campaign_audience(campaign).iterator():
        created = notify(
            user,
            kind=Notification.Kind.CAMPAIGN,
            title=campaign.title,
            body=campaign.body,
            url=campaign.url,
            dedupe_key=f"campaign:{campaign.pk}:{user.pk}",
            email_too=campaign.send_email,
            push_too=campaign.send_push,
        )
        count += created is not None
    campaign.status = Campaign.Status.SENT
    campaign.recipients_count = count
    campaign.sent_at = timezone.now()
    campaign.save(update_fields=["status", "recipients_count", "sent_at"])
    return count


def send_due_campaigns() -> int:
    due = Campaign.objects.filter(status=Campaign.Status.SCHEDULED).filter(
        Q(scheduled_at__isnull=True) | Q(scheduled_at__lte=timezone.now())
    )
    return sum(send_campaign(pk) for pk in due.values_list("pk", flat=True))


# --- Désinscription (RGPD) -----------------------------------------------------------------
def unsubscribe_url(user) -> str:
    token = signing.dumps(user.pk, salt=UNSUBSCRIBE_SALT)
    return f"{settings.FRONTEND_URL.rstrip('/')}/desinscription?token={token}"


def unsubscribe(token: str) -> bool:
    from apps.accounts.models import User

    try:
        user_id = signing.loads(token, salt=UNSUBSCRIBE_SALT)
    except signing.BadSignature:
        return False
    return bool(User.objects.filter(pk=user_id).update(marketing_opt_in=False))
