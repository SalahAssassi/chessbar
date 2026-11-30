"""Logique métier des comptes : inscription et suppression (RGPD)."""

import uuid

from django.db import transaction
from django.utils import timezone

from .models import AdminOTPDevice, User, normalize_email_address

# Rôles qu'un visiteur peut choisir lui-même à l'inscription.
# Organisateur et formateur sont attribués par l'admin (voir docs/decisions.md).
SELF_SERVICE_ROLES = (User.Role.PLAYER, User.Role.VENUE_OWNER)


class AccountError(Exception):
    """Erreur métier affichée telle quelle à l'utilisateur."""


def email_taken(email: str) -> bool:
    return User.objects.filter(email__iexact=normalize_email_address(email)).exists()


@transaction.atomic
def register_user(
    *,
    email: str,
    password: str,
    role: str = User.Role.PLAYER,
    referral_code: str = "",
    **profile,
) -> User:
    if role not in SELF_SERVICE_ROLES:
        raise AccountError("Ce rôle est attribué par l'administrateur.")
    if email_taken(email):
        raise AccountError("Un compte existe déjà avec cet email.")
    user = User.objects.create_user(
        email=normalize_email_address(email),
        password=password,
        role=role,
        accepted_terms_at=timezone.now(),
        **profile,
    )
    if referral_code.strip():
        from apps.loyalty.services import LoyaltyError, attach_referral

        try:
            attach_referral(user, referral_code)
        except LoyaltyError as exc:
            raise AccountError(str(exc)) from exc
    return user


@transaction.atomic
def delete_account(user: User) -> None:
    """Supprime les données personnelles tout en gardant l'historique (parties, paiements).

    Le compte est anonymisé et désactivé : les résultats de tournoi et la comptabilité
    restent cohérents, mais plus rien ne permet d'identifier la personne.
    """
    from apps.notifications.models import DeviceToken, Notification

    DeviceToken.objects.filter(user=user).delete()
    Notification.objects.filter(user=user).delete()
    AdminOTPDevice.objects.filter(user=user).delete()
    if user.avatar:
        user.avatar.delete(save=False)
    anonymous = f"supprime-{uuid.uuid4().hex}@deleted.invalid"
    user.email = anonymous
    user.username = anonymous
    user.first_name = ""
    user.last_name = ""
    user.city = ""
    user.phone = ""
    user.avatar = ""
    user.marketing_opt_in = False
    user.is_active = False
    user.deleted_at = timezone.now()
    user.set_unusable_password()
    user.save()


# --- Candidatures organisateur ------------------------------------------------------
def apply_as_organizer(user, **data):
    from .models import OrganizerApplication

    if user.role in {User.Role.ORGANIZER, User.Role.ADMIN}:
        raise AccountError("Tu es déjà organisateur.")
    if OrganizerApplication.objects.filter(
        user=user, status=OrganizerApplication.Status.PENDING
    ).exists():
        raise AccountError("Ta candidature est déjà en cours d'examen.")
    return OrganizerApplication.objects.create(user=user, **data)


@transaction.atomic
def review_application(application, *, approved: bool, reviewer) -> None:
    from .models import OrganizerApplication

    if application.status != OrganizerApplication.Status.PENDING:
        return
    application.status = (
        OrganizerApplication.Status.APPROVED if approved else OrganizerApplication.Status.REJECTED
    )
    application.reviewed_by = reviewer
    application.reviewed_at = timezone.now()
    application.save(update_fields=["status", "reviewed_by", "reviewed_at"])
    if approved and application.user.role == User.Role.PLAYER:
        application.user.role = User.Role.ORGANIZER
        application.user.save(update_fields=["role"])
