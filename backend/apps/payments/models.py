from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

PERCENT_VALIDATORS = [MinValueValidator(Decimal("0")), MaxValueValidator(Decimal("100"))]

# Devise unique de la plateforme (code ISO en minuscules, comme Stripe)
CURRENCY = "eur"


class SaleType(models.TextChoices):
    TOURNAMENT_TICKET = "tournament_ticket", "Ticket de tournoi"
    COURSE = "course", "Cours / formation"
    TICKET_PACK = "ticket_pack", "Pack de tickets"
    SUBSCRIPTION = "subscription", "Abonnement"
    # Règle seulement (aucun paiement de ce type) : partage de la valeur d'un ticket de pack
    # utilisé pour un tournoi, entre le bar et la plateforme (DECISIONS D8)
    PACK_TICKET_USE = "pack_ticket_use", "Ticket de pack utilisé"
    # Idem pour un tournoi joué avec l'abonnement (valeur : prix mensuel ÷ tournois inclus)
    SUBSCRIPTION_TOURNAMENT = "subscription_tournament", "Tournoi d'abonnement joué"


class RevenueSplitRule(models.Model):
    """Pourcentages de répartition d'une vente, réglés par l'admin de la plateforme.

    - Ticket de tournoi : bar + plateforme (le formateur n'est pas concerné).
    - Cours : formateur + bar (local owner) + plateforme. Le formateur n'a pas
      besoin d'être présent à un événement : il touche sa part à chaque achat.
    """

    # Bénéficiaires autorisés pour chaque type de vente
    ALLOWED = {
        SaleType.TOURNAMENT_TICKET: {"venue", "platform"},
        SaleType.COURSE: {"coach", "venue", "platform"},
        # Packs et abonnements ne sont liés à aucun bar au moment de l'achat (voir DECISIONS D8)
        SaleType.TICKET_PACK: {"platform"},
        SaleType.PACK_TICKET_USE: {"venue", "platform"},
        SaleType.SUBSCRIPTION_TOURNAMENT: {"venue", "platform"},
        SaleType.SUBSCRIPTION: {"platform"},
    }

    sale_type = models.CharField(
        "type de vente", max_length=30, choices=SaleType.choices, unique=True
    )
    platform_percent = models.DecimalField(
        "% plateforme", max_digits=5, decimal_places=2, default=0, validators=PERCENT_VALIDATORS
    )
    venue_percent = models.DecimalField(
        "% bar (local owner)",
        max_digits=5,
        decimal_places=2,
        default=0,
        validators=PERCENT_VALIDATORS,
    )
    coach_percent = models.DecimalField(
        "% formateur", max_digits=5, decimal_places=2, default=0, validators=PERCENT_VALIDATORS
    )
    updated_at = models.DateTimeField("modifié le", auto_now=True)

    class Meta:
        verbose_name = "règle de répartition"
        verbose_name_plural = "règles de répartition (pourcentages)"
        ordering = ["sale_type"]

    def __str__(self):
        parts = [f"plateforme {self.platform_percent} %", f"bar {self.venue_percent} %"]
        if self.sale_type == SaleType.COURSE:
            parts.insert(0, f"formateur {self.coach_percent} %")
        return f"{self.get_sale_type_display()} — " + " · ".join(parts)

    def save(self, *args, **kwargs):
        self.full_clean()
        super().save(*args, **kwargs)

    def clean(self):
        errors = {}
        allowed = self.ALLOWED.get(self.sale_type, set())
        if "coach" not in allowed and self.coach_percent:
            errors["coach_percent"] = "Le formateur ne touche rien sur ce type de vente."
        if "venue" not in allowed and self.venue_percent:
            errors["venue_percent"] = "Le bar ne touche rien sur ce type de vente."
        total = (self.platform_percent or 0) + (self.venue_percent or 0) + (self.coach_percent or 0)
        if total != 100:
            errors["__all__"] = f"Le total doit faire 100 % (actuellement {total} %)."
        if errors:
            raise ValidationError(errors)


class Payment(models.Model):
    """Un achat payé via Stripe Checkout. Les montants sont en centimes.

    La répartition (plateforme / bar / formateur) est figée au moment de l'achat :
    une modification ultérieure de la règle dans l'admin ne change pas les ventes passées.
    """

    class Status(models.TextChoices):
        PENDING = "pending", "En attente de paiement"
        PAID = "paid", "Payé"
        EXPIRED = "expired", "Expiré"
        FAILED = "failed", "Échoué"
        NEEDS_REVIEW = "needs_review", "À vérifier"
        REFUNDED = "refunded", "Remboursé"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="payments",
        verbose_name="acheteur",
    )
    sale_type = models.CharField("type de vente", max_length=30, choices=SaleType.choices)
    tournament = models.ForeignKey(
        "tournaments.Tournament",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="payments",
        verbose_name="tournoi",
    )
    course = models.ForeignKey(
        "academy.Course",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="payments",
        verbose_name="cours",
    )
    ticket_pack = models.ForeignKey(
        "ticketing.TicketPack",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="payments",
        verbose_name="pack de tickets",
    )
    registration = models.ForeignKey(
        "tournaments.Registration",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="payments",
        verbose_name="inscription",
    )

    amount_cents = models.PositiveIntegerField("montant (centimes)")
    currency = models.CharField("devise", max_length=3, default=CURRENCY)
    platform_amount_cents = models.PositiveIntegerField("part plateforme (centimes)")
    venue_amount_cents = models.PositiveIntegerField("part bar (centimes)")
    coach_amount_cents = models.PositiveIntegerField("part formateur (centimes)", default=0)

    status = models.CharField(
        "statut", max_length=20, choices=Status.choices, default=Status.PENDING
    )
    review_reason = models.CharField("motif de vérification", max_length=255, blank=True)
    disputed = models.BooleanField("litige bancaire", default=False)

    stripe_checkout_session_id = models.CharField(
        max_length=255, unique=True, null=True, blank=True
    )
    stripe_checkout_url = models.TextField(blank=True)
    checkout_expires_at = models.DateTimeField("expiration du checkout", null=True, blank=True)
    stripe_payment_intent_id = models.CharField(max_length=255, blank=True)
    stripe_invoice_id = models.CharField(max_length=255, unique=True, null=True, blank=True)
    subscription = models.ForeignKey(
        "ticketing.Subscription",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="payments",
        verbose_name="abonnement",
    )

    created_at = models.DateTimeField("créé le", auto_now_add=True)
    updated_at = models.DateTimeField("modifié le", auto_now=True)
    paid_at = models.DateTimeField("payé le", null=True, blank=True)
    refunded_at = models.DateTimeField("remboursé le", null=True, blank=True)
    stripe_refund_id = models.CharField(max_length=255, blank=True)
    # Contenu numérique (cours) : accord de l'acheteur pour un accès immédiat et renonciation
    # à son droit de rétractation (art. L221-28 13° du Code de la consommation)
    withdrawal_waived_at = models.DateTimeField(
        "renonciation à la rétractation le", null=True, blank=True
    )

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "paiement"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount_cents__gt=0), name="payment_amount_positive"
            ),
            models.CheckConstraint(
                condition=models.Q(
                    amount_cents=models.F("platform_amount_cents")
                    + models.F("venue_amount_cents")
                    + models.F("coach_amount_cents")
                ),
                name="payment_split_matches_total",
            ),
            # Un seul checkout ouvert à la fois par inscription (double clic, onglets multiples)
            models.UniqueConstraint(
                fields=["registration"],
                condition=models.Q(status="pending"),
                name="unique_pending_payment_per_registration",
            ),
        ]

    def __str__(self):
        amount = f"{self.amount_cents / 100:.2f} €"
        return f"Paiement #{self.pk} — {amount} ({self.get_status_display()})"


class Transfer(models.Model):
    """Reversement Stripe Connect de la part d'un bénéficiaire (bar ou formateur).

    Tant que le bénéficiaire n'a pas de compte Stripe Connect, le reversement attend.
    """

    class Beneficiary(models.TextChoices):
        VENUE = "venue", "Bar"
        COACH = "coach", "Formateur"

    class Status(models.TextChoices):
        AWAITING_ONBOARDING = "awaiting_onboarding", "En attente du compte Stripe du bénéficiaire"
        PENDING = "pending", "À envoyer"
        SENT = "sent", "Envoyé"
        FAILED = "failed", "Échoué"
        REVERSED = "reversed", "Annulé (remboursement)"

    payment = models.ForeignKey(
        Payment, on_delete=models.PROTECT, related_name="transfers", verbose_name="paiement"
    )
    # Ticket de pack utilisé : un reversement au bar par inscription (le paiement est le pack)
    registration = models.ForeignKey(
        "tournaments.Registration",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="transfers",
        verbose_name="inscription",
    )
    beneficiary = models.CharField("bénéficiaire", max_length=10, choices=Beneficiary.choices)
    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="incoming_transfers",
        verbose_name="destinataire",
    )
    amount_cents = models.PositiveIntegerField("montant (centimes)")
    currency = models.CharField("devise", max_length=3, default=CURRENCY)
    status = models.CharField(
        "statut", max_length=20, choices=Status.choices, default=Status.PENDING
    )
    stripe_transfer_id = models.CharField(max_length=255, blank=True)
    failure_message = models.CharField("motif d'échec", max_length=255, blank=True)

    created_at = models.DateTimeField("créé le", auto_now_add=True)
    updated_at = models.DateTimeField("modifié le", auto_now=True)
    sent_at = models.DateTimeField("envoyé le", null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "reversement"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(amount_cents__gt=0), name="transfer_amount_positive"
            ),
            models.UniqueConstraint(
                fields=["payment", "beneficiary"],
                condition=models.Q(registration__isnull=True),
                name="unique_transfer_per_beneficiary",
            ),
            models.UniqueConstraint(
                fields=["registration", "beneficiary"],
                condition=models.Q(registration__isnull=False),
                name="unique_transfer_per_registration",
            ),
        ]

    def __str__(self):
        return (
            f"Reversement {self.get_beneficiary_display()} — {self.amount_cents / 100:.2f} € "
            f"({self.get_status_display()})"
        )


class StripeEvent(models.Model):
    """Événement webhook Stripe déjà traité : garantit un traitement unique."""

    event_id = models.CharField(max_length=255, unique=True)
    type = models.CharField(max_length=100)
    received_at = models.DateTimeField("reçu le", auto_now_add=True)

    class Meta:
        ordering = ["-received_at"]
        verbose_name = "événement Stripe"

    def __str__(self):
        return f"{self.type} ({self.event_id})"
