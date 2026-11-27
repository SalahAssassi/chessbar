import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("payments", "0002_default_split_rules"),
        ("tournaments", "0001_initial"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="StripeEvent",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                ("event_id", models.CharField(max_length=255, unique=True)),
                ("type", models.CharField(max_length=100)),
                (
                    "received_at",
                    models.DateTimeField(auto_now_add=True, verbose_name="reçu le"),
                ),
            ],
            options={
                "verbose_name": "événement Stripe",
                "ordering": ["-received_at"],
            },
        ),
        migrations.CreateModel(
            name="Payment",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                (
                    "sale_type",
                    models.CharField(
                        choices=[
                            ("tournament_ticket", "Ticket de tournoi"),
                            ("course", "Cours / formation"),
                        ],
                        max_length=30,
                        verbose_name="type de vente",
                    ),
                ),
                ("amount_cents", models.PositiveIntegerField(verbose_name="montant (centimes)")),
                (
                    "currency",
                    models.CharField(default="eur", max_length=3, verbose_name="devise"),
                ),
                (
                    "platform_amount_cents",
                    models.PositiveIntegerField(verbose_name="part plateforme (centimes)"),
                ),
                (
                    "venue_amount_cents",
                    models.PositiveIntegerField(verbose_name="part bar (centimes)"),
                ),
                (
                    "coach_amount_cents",
                    models.PositiveIntegerField(
                        default=0, verbose_name="part formateur (centimes)"
                    ),
                ),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("pending", "En attente de paiement"),
                            ("paid", "Payé"),
                            ("expired", "Expiré"),
                            ("failed", "Échoué"),
                            ("needs_review", "À vérifier"),
                        ],
                        default="pending",
                        max_length=20,
                        verbose_name="statut",
                    ),
                ),
                (
                    "review_reason",
                    models.CharField(
                        blank=True, max_length=255, verbose_name="motif de vérification"
                    ),
                ),
                (
                    "stripe_checkout_session_id",
                    models.CharField(blank=True, max_length=255, null=True, unique=True),
                ),
                ("stripe_checkout_url", models.TextField(blank=True)),
                (
                    "checkout_expires_at",
                    models.DateTimeField(
                        blank=True, null=True, verbose_name="expiration du checkout"
                    ),
                ),
                ("stripe_payment_intent_id", models.CharField(blank=True, max_length=255)),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="créé le")),
                ("updated_at", models.DateTimeField(auto_now=True, verbose_name="modifié le")),
                ("paid_at", models.DateTimeField(blank=True, null=True, verbose_name="payé le")),
                (
                    "registration",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="payments",
                        to="tournaments.registration",
                        verbose_name="inscription",
                    ),
                ),
                (
                    "tournament",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="payments",
                        to="tournaments.tournament",
                        verbose_name="tournoi",
                    ),
                ),
                (
                    "user",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="payments",
                        to=settings.AUTH_USER_MODEL,
                        verbose_name="acheteur",
                    ),
                ),
            ],
            options={
                "verbose_name": "paiement",
                "ordering": ["-created_at"],
            },
        ),
        migrations.CreateModel(
            name="Transfer",
            fields=[
                (
                    "id",
                    models.BigAutoField(
                        auto_created=True,
                        primary_key=True,
                        serialize=False,
                        verbose_name="ID",
                    ),
                ),
                (
                    "beneficiary",
                    models.CharField(
                        choices=[("venue", "Bar"), ("coach", "Formateur")],
                        max_length=10,
                        verbose_name="bénéficiaire",
                    ),
                ),
                ("amount_cents", models.PositiveIntegerField(verbose_name="montant (centimes)")),
                (
                    "currency",
                    models.CharField(default="eur", max_length=3, verbose_name="devise"),
                ),
                (
                    "status",
                    models.CharField(
                        choices=[
                            (
                                "awaiting_onboarding",
                                "En attente du compte Stripe du bénéficiaire",
                            ),
                            ("pending", "À envoyer"),
                            ("sent", "Envoyé"),
                            ("failed", "Échoué"),
                        ],
                        default="pending",
                        max_length=20,
                        verbose_name="statut",
                    ),
                ),
                ("stripe_transfer_id", models.CharField(blank=True, max_length=255)),
                (
                    "failure_message",
                    models.CharField(blank=True, max_length=255, verbose_name="motif d'échec"),
                ),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="créé le")),
                ("updated_at", models.DateTimeField(auto_now=True, verbose_name="modifié le")),
                ("sent_at", models.DateTimeField(blank=True, null=True, verbose_name="envoyé le")),
                (
                    "payment",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="transfers",
                        to="payments.payment",
                        verbose_name="paiement",
                    ),
                ),
                (
                    "recipient",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="incoming_transfers",
                        to=settings.AUTH_USER_MODEL,
                        verbose_name="destinataire",
                    ),
                ),
            ],
            options={
                "verbose_name": "reversement",
                "ordering": ["-created_at"],
            },
        ),
        migrations.AddConstraint(
            model_name="payment",
            constraint=models.CheckConstraint(
                condition=models.Q(("amount_cents__gt", 0)), name="payment_amount_positive"
            ),
        ),
        migrations.AddConstraint(
            model_name="payment",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    (
                        "amount_cents",
                        models.F("platform_amount_cents")
                        + models.F("venue_amount_cents")
                        + models.F("coach_amount_cents"),
                    )
                ),
                name="payment_split_matches_total",
            ),
        ),
        migrations.AddConstraint(
            model_name="payment",
            constraint=models.UniqueConstraint(
                condition=models.Q(("status", "pending")),
                fields=("registration",),
                name="unique_pending_payment_per_registration",
            ),
        ),
        migrations.AddConstraint(
            model_name="transfer",
            constraint=models.CheckConstraint(
                condition=models.Q(("amount_cents__gt", 0)), name="transfer_amount_positive"
            ),
        ),
        migrations.AddConstraint(
            model_name="transfer",
            constraint=models.UniqueConstraint(
                fields=("payment", "beneficiary"), name="unique_transfer_per_beneficiary"
            ),
        ),
    ]
