from django.conf import settings
from django.db import models

CITY_QUALIFIERS = 12  # « top 12 par ville » (cahier des charges)


class SeasonFinal(models.Model):
    """Phase finale d'une saison, jouée comme un tournoi réservé aux qualifiés.

    - championnat de ville : les 12 meilleurs Elo de la saison dans la ville ;
    - Tournoi des Légendes : les champions de bar de la saison, plus le tenant du titre.
    """

    class Kind(models.TextChoices):
        CITY_CHAMPIONSHIP = "city_championship", "Championnat de fin de saison"
        LEGENDS = "legends", "Tournoi des Légendes"

    tournament = models.OneToOneField(
        "tournaments.Tournament",
        on_delete=models.PROTECT,
        related_name="season_final",
        verbose_name="tournoi",
    )
    season = models.ForeignKey(
        "ratings.Season",
        on_delete=models.PROTECT,
        related_name="finals",
        verbose_name="saison qualificative",
    )
    kind = models.CharField("type", max_length=20, choices=Kind.choices)
    city = models.CharField("ville", max_length=100, blank=True)
    winner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
        verbose_name="vainqueur",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-season__starts_on", "kind", "city"]
        verbose_name = "phase finale"
        verbose_name_plural = "phases finales"
        constraints = [
            models.UniqueConstraint(
                fields=["season", "kind", "city"], name="unique_final_per_season"
            ),
        ]

    def __str__(self):
        label = self.get_kind_display()
        return f"{label} — {self.city} ({self.season})" if self.city else f"{label} ({self.season})"


class Qualification(models.Model):
    class Reason(models.TextChoices):
        CITY_TOP = "city_top", "Top 12 de la ville"
        BAR_CHAMPION = "bar_champion", "Champion de bar"
        TITLE_HOLDER = "title_holder", "Tenant du titre des Légendes"

    final = models.ForeignKey(SeasonFinal, on_delete=models.CASCADE, related_name="qualifications")
    player = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="qualifications"
    )
    reason = models.CharField("motif", max_length=20, choices=Reason.choices)
    rank = models.PositiveSmallIntegerField("rang dans la ville", null=True, blank=True)
    rating = models.IntegerField("Elo à la qualification")
    venue = models.ForeignKey(
        "venues.Venue",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
        verbose_name="bar (champion)",
    )
    free_entry = models.BooleanField(
        "inscription offerte",
        default=False,
        help_text="Le vainqueur des Légendes joue gratuitement les Légendes suivantes.",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["final", "rank", "-rating", "pk"]
        verbose_name = "qualification"
        constraints = [
            models.UniqueConstraint(fields=["final", "player"], name="unique_qualification"),
        ]

    def __str__(self):
        return f"{self.player} → {self.final}"
