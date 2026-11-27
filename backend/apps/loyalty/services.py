"""Parrainage, badges automatiques et carte joueur."""

import logging

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.payments import gateway
from apps.payments.models import Payment
from apps.ratings.models import DEFAULT_RATING, PlayerRating, Season
from apps.ratings.services import leaderboard
from apps.tournaments.models import Registration, Tournament

from .models import Badge, LoyaltySettings, Referral, ReferralCode, UserBadge

logger = logging.getLogger(__name__)

TOURNAMENT_BADGES = {5: "tournaments-5", 10: "tournaments-10", 20: "tournaments-20"}
ELO_GAIN_BADGE, ELO_GAIN = "elo-plus-100", 100
BAR_CHAMPION_BADGE = "bar-champion"


class LoyaltyError(Exception):
    """Erreur métier affichée telle quelle à l'utilisateur."""


# --- Parrainage -------------------------------------------------------------------
def code_for(user) -> ReferralCode:
    try:
        return ReferralCode.objects.get_or_create(user=user)[0]
    except IntegrityError:  # code tiré deux fois (très improbable) : on retente
        return ReferralCode.objects.get_or_create(user=user)[0]


def referral_link(user) -> str:
    return f"{settings.FRONTEND_URL.rstrip('/')}/inscription?parrain={code_for(user).code}"


def attach_referral(referee, code: str) -> Referral:
    owner = ReferralCode.objects.filter(code=code.strip().upper()).select_related("user").first()
    if owner is None or not owner.user.is_active:
        raise LoyaltyError("Code de parrainage inconnu.")
    if owner.user_id == referee.pk:
        raise LoyaltyError("Tu ne peux pas être ton propre parrain.")
    return Referral.objects.create(referrer=owner.user, referee=referee)


def on_subscription_paid(payment: Payment) -> None:
    """1er abonnement payé d'un filleul : la réduction du parrain est attribuée (une fois)."""
    referral = (
        Referral.objects.select_for_update()
        .filter(referee=payment.user, status=Referral.Status.PENDING)
        .first()
    )
    if referral is None:
        return
    referral.status = Referral.Status.PROCESSING
    referral.reward_cents = LoyaltySettings.current().referral_reward_cents
    referral.save(update_fields=["status", "reward_cents"])

    from .tasks import reward_referral

    transaction.on_commit(lambda: reward_referral.delay(referral.pk))


def reward_referral(referral_id: int) -> Referral:
    """Crédite le solde Stripe du parrain. Idempotent (clé dérivée du parrainage)."""
    from apps.ticketing.subscriptions import ensure_customer

    with transaction.atomic():
        referral = (
            Referral.objects.select_for_update().select_related("referrer").get(pk=referral_id)
        )
        if referral.status not in {Referral.Status.PROCESSING, Referral.Status.FAILED}:
            return referral
        if referral.reward_cents == 0:
            referral.status = Referral.Status.REWARDED
            referral.rewarded_at = timezone.now()
            referral.save(update_fields=["status", "rewarded_at"])
            return referral
        try:
            customer = ensure_customer(referral.referrer)
            referral.stripe_balance_transaction_id = gateway.credit_customer_balance(
                customer_id=customer,
                amount_cents=referral.reward_cents,
                reference=f"referral-{referral.pk}",
                description="Parrainage ChessBar : réduction offerte",
            )
        except gateway.PaymentGatewayError as exc:
            logger.warning("Récompense de parrainage %s en échec : %s", referral.pk, exc)
            referral.status = Referral.Status.FAILED
            referral.error = str(exc)[:255]
            referral.save(update_fields=["status", "error"])
            return referral
        referral.status = Referral.Status.REWARDED
        referral.error = ""
        referral.rewarded_at = timezone.now()
        referral.save()
        return referral


def referral_summary(user) -> dict:
    made = Referral.objects.filter(referrer=user)
    rewarded = made.filter(status=Referral.Status.REWARDED)
    return {
        "code": code_for(user).code,
        "link": referral_link(user),
        "referrals": made.count(),
        "rewarded": rewarded.count(),
        "total_reward_cents": sum(rewarded.values_list("reward_cents", flat=True)),
        "reward_cents": LoyaltySettings.current().referral_reward_cents,
    }


# --- Badges --------------------------------------------------------------------------
def award(user, code: str, **context) -> bool:
    """Attribue un badge s'il n'est pas déjà obtenu (dans ce contexte). Renvoie True si nouveau."""
    badge = Badge.objects.get(code=code)
    _, created = UserBadge.objects.get_or_create(user=user, badge=badge, **context)
    return created


def evaluate_player(user) -> None:
    played = Registration.objects.filter(
        player=user,
        status=Registration.Status.CONFIRMED,
        tournament__status=Tournament.Status.FINISHED,
    ).count()
    for threshold, code in TOURNAMENT_BADGES.items():
        if played >= threshold:
            award(user, code)
    rating = PlayerRating.objects.filter(user=user).first()
    if rating and rating.peak_rating >= DEFAULT_RATING + ELO_GAIN:
        award(user, ELO_GAIN_BADGE)


def on_tournament_finished(tournament: Tournament) -> None:
    players = tournament.registrations.filter(status=Registration.Status.CONFIRMED)
    for registration in players.select_related("player"):
        evaluate_player(registration.player)


@transaction.atomic
def crown_bar_champions(season: Season) -> int:
    """Fin de saison : le meilleur Elo de chaque bar (parmi ses joueurs) devient champion."""
    from apps.venues.models import Venue

    crowned = 0
    for venue in Venue.objects.filter(rating_changes__season=season).distinct():
        best = leaderboard(season=season, venue_slug=venue.slug).first()
        if best and award(best.user, BAR_CHAMPION_BADGE, venue=venue, season=season):
            crowned += 1
    return crowned


def player_badges(user):
    return UserBadge.objects.filter(user=user).select_related("badge", "venue", "season")
