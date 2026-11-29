"""Ticket de pack utilisé : 45 % pour le bar, 55 % pour la plateforme (DECISIONS D8)."""

from decimal import Decimal

from django.db import migrations


def create(apps, schema_editor):
    apps.get_model("payments", "RevenueSplitRule").objects.get_or_create(
        sale_type="pack_ticket_use",
        defaults={
            "platform_percent": Decimal("55"),
            "venue_percent": Decimal("45"),
            "coach_percent": Decimal("0"),
        },
    )


def remove(apps, schema_editor):
    apps.get_model("payments", "RevenueSplitRule").objects.filter(
        sale_type="pack_ticket_use"
    ).delete()


class Migration(migrations.Migration):
    dependencies = [("payments", "0009_remove_transfer_unique_transfer_per_beneficiary_and_more")]

    operations = [migrations.RunPython(create, remove)]
