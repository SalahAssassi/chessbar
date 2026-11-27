from decimal import Decimal

from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

PERCENT_VALIDATORS = [MinValueValidator(Decimal("0")), MaxValueValidator(Decimal("100"))]


class SaleType(models.TextChoices):
    TOURNAMENT_TICKET = "tournament_ticket", "Ticket de tournoi"
    COURSE = "course", "Cours / formation"


class RevenueSplitRule(models.Model):
    """Pourcentages de répartition d'une vente, réglés par l'admin de la plateforme.

    - Ticket de tournoi : bar + plateforme (le formateur n'est pas concerné).
    - Cours : formateur + bar (local owner) + plateforme. Le formateur n'a pas
      besoin d'être présent à un événement : il touche sa part à chaque achat.
    """

    # Bénéficiaires autorisés pour chaque type de vente
    ALLOWED = {
        SaleType.TOURNAMENT_TICKET: {"venue", "platform"},
        SaleType.COURSE: {"coach", "venue", "platform"},
    }

    sale_type = models.CharField(
        "type de vente", max_length=30, choices=SaleType.choices, unique=True
    )
    platform_percent = models.DecimalField(
        "% plateforme", max_digits=5, decimal_places=2, default=0, validators=PERCENT_VALIDATORS
    )
    venue_percent = models.DecimalField(
        "% bar (local owner)",
        max_digits=5,
        decimal_places=2,
        default=0,
        validators=PERCENT_VALIDATORS,
    )
    coach_percent = models.DecimalField(
        "% formateur", max_digits=5, decimal_places=2, default=0, validators=PERCENT_VALIDATORS
    )
    updated_at = models.DateTimeField("modifié le", auto_now=True)

    class Meta:
        verbose_name = "règle de répartition"
        verbose_name_plural = "règles de répartition (pourcentages)"
        ordering = ["sale_type"]

    def __str__(self):
        parts = [f"plateforme {self.platform_percent} %", f"bar {self.venue_percent} %"]
        if self.sale_type == SaleType.COURSE:
            parts.insert(0, f"formateur {self.coach_percent} %")
        return f"{self.get_sale_type_display()} — " + " · ".join(parts)

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    def clean(self):
        errors = {}
        allowed = self.ALLOWED.get(self.sale_type, set())
        if "coach" not in allowed and self.coach_percent:
            errors["coach_percent"] = "Le formateur ne touche rien sur un ticket de tournoi."
        total = (self.platform_percent or 0) + (self.venue_percent or 0) + (self.coach_percent or 0)
        if total != 100:
            errors["__all__"] = f"Le total doit faire 100 % (actuellement {total} %)."
        if errors:
            raise ValidationError(errors)
