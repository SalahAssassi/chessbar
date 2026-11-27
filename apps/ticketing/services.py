"""Logique métier des tickets : packs, solde, fidélité, inscription avec un ticket."""

from django.db import IntegrityError, transaction

from apps.payments import services as payments
from apps.payments.models import Payment, SaleType
from apps.tournaments.models import Registration, Tournament
from apps.tournaments.services import TournamentError, register_player

from .models import TicketMovement, TicketPack, TicketWallet

# Fidélité : 1 ticket offert à chaque tranche de 10 tickets achetés (11e offert)
LOYALTY_EVERY = 10


class TicketError(Exception):
    """Erreur métier affichée telle quelle à l'utilisateur."""


def _locked_wallet(user) -> TicketWallet:
    """Solde verrouillé (créé au besoin) : sérialise les débits et crédits concurrents."""
    try:
        with transaction.atomic():
            TicketWallet.objects.get_or_create(user=user)
    except IntegrityError:
        pass  # créé en parallèle par une autre requête
    return TicketWallet.objects.select_for_update().get(user=user)


def _move(wallet: TicketWallet, delta: int, reason: str, **links) -> None:
    wallet.balance += delta
    wallet.save(update_fields=["balance", "purchased_total", "updated_at"])
    TicketMovement.objects.create(wallet=wallet, delta=delta, reason=reason, **links)


def _count_purchase(wallet: TicketWallet, count: int, payment: Payment | None) -> int:
    """Ajoute `count` au cumul d'achats et crédite les tickets fidélité gagnés."""
    before = wallet.purchased_total
    wallet.purchased_total += count
    bonus = wallet.purchased_total // LOYALTY_EVERY - before // LOYALTY_EVERY
    if bonus:
        _move(wallet, bonus, TicketMovement.Reason.LOYALTY_BONUS, payment=payment)
    else:
        wallet.save(update_fields=["purchased_total", "updated_at"])
    return bonus


def tickets_until_free(wallet: TicketWallet) -> int:
    return LOYALTY_EVERY - wallet.purchased_total % LOYALTY_EVERY


# --- Achat de packs ---------------------------------------------------------------
def start_pack_checkout(pack: TicketPack, user) -> payments.CheckoutStart:
    if not pack.is_active:
        raise TicketError("Ce pack n'est plus en vente.")
    payment = payments.create_pending_payment(
        user, sale_type=SaleType.TICKET_PACK, amount_cents=pack.price_cents, ticket_pack=pack
    )
    return payments.open_checkout(
        payment,
        product_name=f"{pack.name} — {pack.tickets} tickets ChessBar",
        return_path="espace/tickets",
    )


@transaction.atomic
def credit_pack(payment: Payment) -> None:
    """Paiement d'un pack confirmé par Stripe : crédite les tickets (+ fidélité)."""
    wallet = _locked_wallet(payment.user)
    tickets = payment.ticket_pack.tickets
    _move(wallet, tickets, TicketMovement.Reason.PURCHASE, payment=payment)
    _count_purchase(wallet, tickets, payment)


@transaction.atomic
def count_unit_ticket(payment: Payment) -> None:
    """Ticket à l'unité payé par carte : compte pour la fidélité (déjà utilisé)."""
    wallet = _locked_wallet(payment.user)
    _count_purchase(wallet, 1, payment)


# --- Utilisation ------------------------------------------------------------------
@transaction.atomic
def register_with_ticket(tournament: Tournament, user) -> Registration:
    wallet = _locked_wallet(user)
    if wallet.balance < 1:
        raise TicketError("Tu n'as plus de ticket : achète un pack ou paie par carte.")
    try:
        registration = register_player(
            tournament, user, payment_method=Registration.PaymentMethod.TICKET
        )
    except TournamentError as exc:
        raise TicketError(str(exc)) from exc
    _move(wallet, -1, TicketMovement.Reason.TOURNAMENT_ENTRY, registration=registration)
    return registration


@transaction.atomic
def refund_ticket(registration: Registration) -> None:
    wallet = _locked_wallet(registration.player)
    _move(wallet, 1, TicketMovement.Reason.REFUND, registration=registration)


@transaction.atomic
def grant_tickets(user, count: int, note: str = "") -> None:
    if count <= 0:
        raise TicketError("Le nombre de tickets offerts doit être positif.")
    wallet = _locked_wallet(user)
    _move(wallet, count, TicketMovement.Reason.ADMIN_GRANT, note=note[:255])


@transaction.atomic
def revoke_pack(payment: Payment) -> None:
    """Remboursement d'un pack : reprend ses tickets (et la fidélité gagnée avec).

    Impossible si le joueur a déjà utilisé une partie de ces tickets.
    """
    credited = TicketMovement.objects.filter(
        payment=payment,
        reason__in=[TicketMovement.Reason.PURCHASE, TicketMovement.Reason.LOYALTY_BONUS],
    )
    total = sum(credited.values_list("delta", flat=True))
    if (
        total <= 0
        or TicketMovement.objects.filter(
            payment=payment, reason=TicketMovement.Reason.PACK_REFUND
        ).exists()
    ):
        return
    wallet = _locked_wallet(payment.user)
    if wallet.balance < total:
        raise payments.RefundError(
            f"Le joueur a déjà utilisé des tickets de ce pack (solde {wallet.balance} / {total})."
        )
    wallet.purchased_total = max(wallet.purchased_total - payment.ticket_pack.tickets, 0)
    _move(wallet, -total, TicketMovement.Reason.PACK_REFUND, payment=payment)
