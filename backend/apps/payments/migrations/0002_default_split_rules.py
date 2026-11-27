"""Crée les deux règles de répartition par défaut (modifiables ensuite dans l'admin)."""
from decimal import Decimal

from django.db import migrations

DEFAULTS = [
    # Ticket de tournoi : bar + plateforme (70/30, comme le cahier des charges)
    {"sale_type": "tournament_ticket", "venue_percent": Decimal("70"),
     "platform_percent": Decimal("30"), "coach_percent": Decimal("0")},
    # Cours : formateur + bar + plateforme (valeurs de départ, à ajuster par l'admin)
    {"sale_type": "course", "coach_percent": Decimal("70"),
     "venue_percent": Decimal("10"), "platform_percent": Decimal("20")},
]


def create_defaults(apps, schema_editor):
    Rule = apps.get_model("payments", "RevenueSplitRule")
    for data in DEFAULTS:
        Rule.objects.get_or_create(sale_type=data["sale_type"], defaults=data)


def remove_defaults(apps, schema_editor):
    Rule = apps.get_model("payments", "RevenueSplitRule")
    Rule.objects.filter(sale_type__in=[d["sale_type"] for d in DEFAULTS]).delete()


class Migration(migrations.Migration):
    dependencies = [("payments", "0001_initial")]

    operations = [migrations.RunPython(create_defaults, remove_defaults)]
