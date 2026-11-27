"""Packs du cahier des charges : 10 tickets = 45 €, 20 tickets = 70 € (modifiables dans l'admin)."""

from django.db import migrations

DEFAULTS = [
    {"name": "Pack 10", "tickets": 10, "price_cents": 4500, "position": 1},
    {"name": "Pack 20", "tickets": 20, "price_cents": 7000, "position": 2},
]


def create(apps, schema_editor):
    TicketPack = apps.get_model("ticketing", "TicketPack")
    for data in DEFAULTS:
        TicketPack.objects.get_or_create(tickets=data["tickets"], defaults=data)


def remove(apps, schema_editor):
    TicketPack = apps.get_model("ticketing", "TicketPack")
    TicketPack.objects.filter(tickets__in=[d["tickets"] for d in DEFAULTS]).delete()


class Migration(migrations.Migration):
    dependencies = [("ticketing", "0001_initial")]

    operations = [migrations.RunPython(create, remove)]
