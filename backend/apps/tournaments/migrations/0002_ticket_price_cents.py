"""Prix du ticket en centimes (int) au lieu d'euros décimaux — règle AGENTS §4.4."""

from django.db import migrations, models


def euros_to_cents(apps, schema_editor):
    Tournament = apps.get_model("tournaments", "Tournament")
    for t in Tournament.objects.all():
        t.ticket_price_cents = int(round(t.ticket_price * 100))
        t.save(update_fields=["ticket_price_cents"])


def cents_to_euros(apps, schema_editor):
    Tournament = apps.get_model("tournaments", "Tournament")
    for t in Tournament.objects.all():
        t.ticket_price = t.ticket_price_cents / 100
        t.save(update_fields=["ticket_price"])


class Migration(migrations.Migration):
    dependencies = [("tournaments", "0001_initial")]

    operations = [
        migrations.AddField(
            model_name="tournament",
            name="ticket_price_cents",
            field=models.PositiveIntegerField(
                default=500, help_text="500 = 5,00 €", verbose_name="prix du ticket (centimes)"
            ),
        ),
        migrations.RunPython(euros_to_cents, cents_to_euros),
        migrations.RemoveField(model_name="tournament", name="ticket_price"),
    ]
