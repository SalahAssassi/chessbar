"""Tournoi joué avec l'abonnement : 45 % bar, 55 % plateforme (DECISIONS D8)."""

from decimal import Decimal

from django.db import migrations


def create(apps, schema_editor):
    apps.get_model("payments", "RevenueSplitRule").objects.get_or_create(
        sale_type="subscription_tournament",
        defaults={
            "platform_percent": Decimal("55"),
            "venue_percent": Decimal("45"),
            "coach_percent": Decimal("0"),
        },
    )


def remove(apps, schema_editor):
    apps.get_model("payments", "RevenueSplitRule").objects.filter(
        sale_type="subscription_tournament"
    ).delete()


class Migration(migrations.Migration):
    dependencies = [("payments", "0011_alter_payment_sale_type_and_more")]

    operations = [migrations.RunPython(create, remove)]
