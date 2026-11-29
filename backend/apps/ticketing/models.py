from django.conf import settings
from django.db import models


class TicketPack(models.Model):
    """Pack de tickets en vente (prix réglables dans l'admin). Montants en centimes."""

    name = models.CharField("nom", max_length=80)
    tickets = models.PositiveSmallIntegerField("nombre de tickets")
    price_cents = models.PositiveIntegerField("prix (centimes)", help_text="4500 = 45,00 €")
    is_active = models.BooleanField("en vente", default=True)
    position = models.PositiveSmallIntegerField("ordre d'affichage", default=0)

    class Meta:
        ordering = ["position", "tickets"]
        verbose_name = "pack de tickets"
        verbose_name_plural = "packs de tickets"
        constraints = [
            models.CheckConstraint(condition=models.Q(tickets__gt=0), name="pack_has_tickets"),
            models.CheckConstraint(
                condition=models.Q(price_cents__gt=0), name="pack_price_positive"
            ),
        ]

    def __str__(self):
        return f"{self.name} — {self.tickets} tickets à {self.price_cents / 100:.2f} €"


class TicketWallet(models.Model):
    """Solde de tickets d'un joueur. Chaque mouvement est tracé dans TicketMovement."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="ticket_wallet"
    )
    balance = models.PositiveIntegerField("solde", default=0)
    purchased_total = models.PositiveIntegerField(
        "tickets achetés (cumul)", default=0, help_text="Sert au calcul de la fidélité."
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "solde de tickets"
        verbose_name_plural = "soldes de tickets"

    def __str__(self):
        return f"{self.user} — {self.balance} ticket(s)"


class TicketLot(models.Model):
    """Tickets crédités ensemble, avec la valeur payée par ticket.

    Sert à reverser au bar sa part de la valeur d'un ticket quand il est utilisé
    (DECISIONS D8). Tickets offerts (fidélité, admin) : valeur nulle.
    """

    wallet = models.ForeignKey(TicketWallet, on_delete=models.CASCADE, related_name="lots")
    payment = models.ForeignKey(
        "payments.Payment", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    quantity = models.PositiveIntegerField("tickets crédités")
    remaining = models.PositiveIntegerField("tickets restants")
    unit_value_cents = models.PositiveIntegerField("valeur d'un ticket (centimes)", default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "pk"]
        verbose_name = "lot de tickets"
        verbose_name_plural = "lots de tickets"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(remaining__lte=models.F("quantity")), name="lot_remaining_le_qty"
            ),
        ]

    def __str__(self):
        return f"{self.remaining}/{self.quantity} à {self.unit_value_cents / 100:.2f} €"


class TicketMovement(models.Model):
    """Journal (non modifiable) des entrées et sorties de tickets."""

    class Reason(models.TextChoices):
        PURCHASE = "purchase", "Achat d'un pack"
        LOYALTY_BONUS = "loyalty_bonus", "Ticket fidélité offert"
        TOURNAMENT_ENTRY = "tournament_entry", "Inscription à un tournoi"
        REFUND = "refund", "Désinscription (ticket rendu)"
        ADMIN_GRANT = "admin_grant", "Offert par l'administrateur"
        PACK_REFUND = "pack_refund", "Pack remboursé"

    wallet = models.ForeignKey(TicketWallet, on_delete=models.CASCADE, related_name="movements")
    delta = models.IntegerField("variation")
    reason = models.CharField("motif", max_length=20, choices=Reason.choices)
    payment = models.ForeignKey(
        "payments.Payment", on_delete=models.PROTECT, null=True, blank=True, related_name="+"
    )
    registration = models.ForeignKey(
        "tournaments.Registration",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    lot = models.ForeignKey(
        TicketLot, on_delete=models.PROTECT, null=True, blank=True, related_name="movements"
    )
    note = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-pk"]
        verbose_name = "mouvement de tickets"
        constraints = [
            models.CheckConstraint(condition=~models.Q(delta=0), name="movement_not_zero"),
        ]

    def __str__(self):
        return f"{self.delta:+d} — {self.get_reason_display()}"


class SubscriptionPlan(models.Model):
    """Formule d'abonnement (tarifs réglables dans l'admin). Montants en centimes."""

    name = models.CharField("nom", max_length=80)
    months = models.PositiveSmallIntegerField("durée facturée (mois)")
    price_cents = models.PositiveIntegerField(
        "prix par période (centimes)", help_text="4197 = 41,97 € tous les 3 mois"
    )
    tournaments_per_month = models.PositiveSmallIntegerField("tournois inclus par mois", default=4)
    is_active = models.BooleanField("en vente", default=True)
    position = models.PositiveSmallIntegerField("ordre d'affichage", default=0)

    class Meta:
        ordering = ["position", "months"]
        verbose_name = "formule d'abonnement"
        verbose_name_plural = "formules d'abonnement"
        constraints = [
            models.CheckConstraint(condition=models.Q(months__gt=0), name="plan_months_positive"),
            models.CheckConstraint(
                condition=models.Q(price_cents__gt=0), name="plan_price_positive"
            ),
        ]

    def __str__(self):
        return f"{self.name} — {self.price_cents / 100:.2f} € / {self.months} mois"

    @property
    def monthly_price_cents(self) -> int:
        return self.price_cents // self.months


class Subscription(models.Model):
    """Abonnement d'un joueur : géré par Stripe Billing, ou offert par l'admin."""

    class Status(models.TextChoices):
        INCOMPLETE = "incomplete", "En attente du premier paiement"
        ACTIVE = "active", "Actif"
        PAST_DUE = "past_due", "Paiement en retard"
        CANCELED = "canceled", "Terminé"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="subscriptions"
    )
    plan = models.ForeignKey(SubscriptionPlan, on_delete=models.PROTECT, related_name="+")
    status = models.CharField(
        "statut", max_length=12, choices=Status.choices, default=Status.INCOMPLETE
    )
    stripe_subscription_id = models.CharField(max_length=255, unique=True, null=True, blank=True)
    current_period_start = models.DateTimeField("début de période", null=True, blank=True)
    current_period_end = models.DateTimeField("fin de période", null=True, blank=True)
    cancel_at_period_end = models.BooleanField("résilié en fin de période", default=False)
    is_gift = models.BooleanField("offert", default=False)
    note = models.CharField(max_length=255, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "abonnement"

    def __str__(self):
        return f"{self.user} — {self.plan.name} ({self.get_status_display()})"

    @property
    def renews(self) -> bool:
        return bool(self.stripe_subscription_id) and not self.cancel_at_period_end
