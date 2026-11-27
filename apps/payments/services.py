"""Calcul de la répartition d'un paiement entre plateforme, bar et formateur."""

from dataclasses import dataclass
from decimal import ROUND_DOWN, Decimal

from .models import RevenueSplitRule, SaleType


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
