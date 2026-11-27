import secrets

from django.conf import settings
from django.db import models

CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # sans 0/O ni 1/I : lisible à l'oral


def new_referral_code() -> str:
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(8))


class LoyaltySettings(models.Model):
    """Réglages du parrainage (une seule ligne, modifiable dans l'admin)."""

    referral_reward_cents = models.PositiveIntegerField(
        "réduction du parrain (centimes)",
        default=500,
        help_text="Créditée sur la prochaine facture d'abonnement du parrain.",
    )

    class Meta:
        verbose_name = "réglages fidélité"
        verbose_name_plural = "réglages fidélité"

    def __str__(self):
        return "Réglages fidélité"

    @classmethod
    def current(cls) -> "LoyaltySettings":
        return cls.objects.get_or_create(pk=1)[0]


class ReferralCode(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="referral_code"
    )
    code = models.CharField(max_length=12, unique=True, default=new_referral_code)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "code de parrainage"
        verbose_name_plural = "codes de parrainage"

    def __str__(self):
        return f"{self.code} ({self.user})"


class Referral(models.Model):
    """Lien parrain → filleul. Le parrain est récompensé au 1er abonnement payé du filleul."""

    class Status(models.TextChoices):
        PENDING = "pending", "En attente d'un abonnement du filleul"
        PROCESSING = "processing", "Réduction en cours d'attribution"
        REWARDED = "rewarded", "Réduction attribuée"
        FAILED = "failed", "Échec (à relancer)"

    referrer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="referrals_made",
        verbose_name="parrain",
    )
    referee = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="referred_by",
        verbose_name="filleul",
    )
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING)
    reward_cents = models.PositiveIntegerField("réduction (centimes)", default=0)
    stripe_balance_transaction_id = models.CharField(max_length=255, blank=True)
    error = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    rewarded_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "parrainage"
        constraints = [
            models.CheckConstraint(
                condition=~models.Q(referrer=models.F("referee")), name="no_self_referral"
            ),
        ]

    def __str__(self):
        return f"{self.referrer} → {self.referee} ({self.get_status_display()})"


class Badge(models.Model):
    code = models.SlugField(max_length=40, unique=True)
    name = models.CharField("nom", max_length=80)
    description = models.CharField(max_length=255)
    icon = models.CharField("icône", max_length=40, help_text="Nom d'icône côté front")
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ["position"]
        verbose_name = "badge"

    def __str__(self):
        return self.name


class UserBadge(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="badges"
    )
    badge = models.ForeignKey(Badge, on_delete=models.PROTECT, related_name="awards")
    # Contexte facultatif (ex. bar et saison du titre de champion)
    venue = models.ForeignKey(
        "venues.Venue", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    season = models.ForeignKey(
        "ratings.Season", on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    awarded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-awarded_at"]
        verbose_name = "badge obtenu"
        verbose_name_plural = "badges obtenus"
        constraints = [
            models.UniqueConstraint(
                fields=["user", "badge", "venue", "season"],
                name="unique_badge_award",
                nulls_distinct=False,
            ),
        ]

    def __str__(self):
        return f"{self.user} — {self.badge}"
