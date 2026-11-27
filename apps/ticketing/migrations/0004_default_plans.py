"""Formules du cahier des charges : 1 mois 15,99 € ; 3 mois 13,99 €/mois (41,97 €)."""

from django.db import migrations

DEFAULTS = [
    {"name": "1 mois", "months": 1, "price_cents": 1599, "position": 1},
    {"name": "3 mois", "months": 3, "price_cents": 4197, "position": 2},
]


def create(apps, schema_editor):
    Plan = apps.get_model("ticketing", "SubscriptionPlan")
    for data in DEFAULTS:
        Plan.objects.get_or_create(months=data["months"], defaults=data)


def remove(apps, schema_editor):
    Plan = apps.get_model("ticketing", "SubscriptionPlan")
    Plan.objects.filter(months__in=[d["months"] for d in DEFAULTS]).delete()


class Migration(migrations.Migration):
    dependencies = [("ticketing", "0003_subscriptionplan_subscription")]

    operations = [migrations.RunPython(create, remove)]
