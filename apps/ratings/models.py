from django.conf import settings
from django.db import models

DEFAULT_RATING = 1200


class Season(models.Model):
    """Saison de classement (par défaut janvier–juin et juillet–décembre, modifiable)."""

    name = models.CharField("nom", max_length=80)
    starts_on = models.DateField("début")
    ends_on = models.DateField("fin (incluse)")

    class Meta:
        ordering = ["-starts_on"]
        verbose_name = "saison"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(ends_on__gte=models.F("starts_on")), name="season_dates_order"
            ),
            models.UniqueConstraint(fields=["starts_on"], name="unique_season_start"),
        ]

    def __str__(self):
        return self.name


class PlayerRating(models.Model):
    """Elo interne courant d'un joueur (continu d'une saison à l'autre)."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="rating"
    )
    rating = models.IntegerField("Elo", default=DEFAULT_RATING)
    peak_rating = models.IntegerField("meilleur Elo", default=DEFAULT_RATING)
    games_played = models.PositiveIntegerField("parties classées", default=0)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-rating"]
        verbose_name = "classement Elo"
        verbose_name_plural = "classements Elo"

    def __str__(self):
        return f"{self.user} — {self.rating}"


class RatingChange(models.Model):
    """Variation d'Elo d'un joueur sur une partie : historique et correction des résultats."""

    game = models.ForeignKey(
        "tournaments.Game", on_delete=models.CASCADE, related_name="rating_changes"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="rating_changes"
    )
    season = models.ForeignKey(Season, on_delete=models.PROTECT, related_name="rating_changes")
    venue = models.ForeignKey(
        "venues.Venue", on_delete=models.PROTECT, related_name="rating_changes"
    )
    color = models.CharField(max_length=1, choices=[("W", "Blancs"), ("B", "Noirs")])
    score = models.DecimalField("score", max_digits=2, decimal_places=1)  # 1, 0.5, 0
    opponent = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="+"
    )
    opponent_rating = models.IntegerField("Elo de l'adversaire avant la partie")
    rating_before = models.IntegerField()
    rating_after = models.IntegerField()
    played_at = models.DateTimeField()

    class Meta:
        ordering = ["-played_at", "-pk"]
        verbose_name = "variation d'Elo"
        constraints = [
            models.UniqueConstraint(fields=["game", "user"], name="unique_rating_change"),
        ]
        indexes = [models.Index(fields=["season", "venue"])]

    def __str__(self):
        return f"{self.user} {self.delta:+d}"

    @property
    def delta(self) -> int:
        return self.rating_after - self.rating_before
