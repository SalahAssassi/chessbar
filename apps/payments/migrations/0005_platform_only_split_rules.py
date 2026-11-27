"""Packs de tickets et abonnements : 100 % plateforme par défaut (voir DECISIONS D8)."""

from decimal import Decimal

from django.db import migrations

SALE_TYPES = ["ticket_pack", "subscription"]


def create(apps, schema_editor):
    Rule = apps.get_model("payments", "RevenueSplitRule")
    for sale_type in SALE_TYPES:
        Rule.objects.get_or_create(
            sale_type=sale_type,
            defaults={
                "platform_percent": Decimal("100"),
                "venue_percent": Decimal("0"),
                "coach_percent": Decimal("0"),
            },
        )


def remove(apps, schema_editor):
    apps.get_model("payments", "RevenueSplitRule").objects.filter(
        sale_type__in=SALE_TYPES
    ).delete()


class Migration(migrations.Migration):
    dependencies = [("payments", "0004_payment_ticket_pack_alter_payment_sale_type_and_more")]

    operations = [migrations.RunPython(create, remove)]
