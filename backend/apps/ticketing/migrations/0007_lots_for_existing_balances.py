"""Soldes existants : un lot par solde, valorisé au prix moyen des packs achetés."""

from django.db import migrations
from django.db.models import Sum


def create(apps, schema_editor):
    Wallet = apps.get_model("ticketing", "TicketWallet")
    Lot = apps.get_model("ticketing", "TicketLot")
    Movement = apps.get_model("ticketing", "TicketMovement")
    for wallet in Wallet.objects.filter(balance__gt=0):
        if Lot.objects.filter(wallet=wallet).exists():
            continue
        purchases = Movement.objects.filter(
            wallet=wallet, reason="purchase", payment__status="paid"
        )
        tickets = purchases.aggregate(n=Sum("delta"))["n"] or 0
        paid = purchases.aggregate(c=Sum("payment__amount_cents"))["c"] or 0
        last = purchases.order_by("-pk").first()
        Lot.objects.create(
            wallet=wallet,
            payment_id=last.payment_id if last else None,
            quantity=wallet.balance,
            remaining=wallet.balance,
            unit_value_cents=paid // tickets if tickets else 0,
        )


class Migration(migrations.Migration):
    dependencies = [
        ("ticketing", "0006_ticketlot_ticketmovement_lot_and_more"),
        ("payments", "0010_pack_ticket_use_split_rule"),
    ]

    operations = [migrations.RunPython(create, migrations.RunPython.noop)]
