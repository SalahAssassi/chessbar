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


class TicketMovement(models.Model):
    """Journal (non modifiable) des entrées et sorties de tickets."""

    class Reason(models.TextChoices):
        PURCHASE = "purchase", "Achat d'un pack"
        LOYALTY_BONUS = "loyalty_bonus", "Ticket fidélité offert"
        TOURNAMENT_ENTRY = "tournament_entry", "Inscription à un tournoi"
        REFUND = "refund", "Désinscription (ticket rendu)"
        ADMIN_GRANT = "admin_grant", "Offert par l'administrateur"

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
