"""Logique métier des tickets : packs, solde, fidélité, inscription avec un ticket."""

from django.db import IntegrityError, transaction

from apps.payments import services as payments
from apps.payments.models import Payment, SaleType, Transfer
from apps.tournaments.models import Registration, Tournament
from apps.tournaments.services import TournamentError, register_player

from .models import TicketLot, TicketMovement, TicketPack, TicketWallet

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


def _move(wallet: TicketWallet, delta: int, reason: str, **links) -> TicketMovement:
    wallet.balance += delta
    wallet.save(update_fields=["balance", "purchased_total", "updated_at"])
    return TicketMovement.objects.create(wallet=wallet, delta=delta, reason=reason, **links)


def _credit(
    wallet: TicketWallet, count: int, reason: str, *, unit_value_cents: int = 0, **links
) -> TicketMovement:
    """Crédite `count` tickets dans un nouveau lot (valeur unitaire payée, 0 si offert)."""
    lot = TicketLot.objects.create(
        wallet=wallet,
        payment=links.get("payment"),
        quantity=count,
        remaining=count,
        unit_value_cents=unit_value_cents,
    )
    return _move(wallet, count, reason, lot=lot, **links)


def _count_purchase(wallet: TicketWallet, count: int, payment: Payment | None) -> int:
    """Ajoute `count` au cumul d'achats et crédite les tickets fidélité gagnés."""
    before = wallet.purchased_total
    wallet.purchased_total += count
    bonus = wallet.purchased_total // LOYALTY_EVERY - before // LOYALTY_EVERY
    if bonus:
        _credit(wallet, bonus, TicketMovement.Reason.LOYALTY_BONUS, payment=payment)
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
    _credit(
        wallet,
        tickets,
        TicketMovement.Reason.PURCHASE,
        unit_value_cents=payment.amount_cents // tickets,  # 45 € / 10 = 4,50 €
        payment=payment,
    )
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
    lot = (
        TicketLot.objects.select_for_update().filter(wallet=wallet, remaining__gt=0).first()
    )  # le plus ancien lot d'abord
    if lot:
        lot.remaining -= 1
        lot.save(update_fields=["remaining"])
    _move(wallet, -1, TicketMovement.Reason.TOURNAMENT_ENTRY, registration=registration, lot=lot)
    return registration


@transaction.atomic
def refund_ticket(registration: Registration) -> None:
    wallet = _locked_wallet(registration.player)
    entry = _entry_movement(registration)
    lot = entry.lot if entry else None
    if lot is None:
        _credit(wallet, 1, TicketMovement.Reason.REFUND, registration=registration)
        return
    lot = TicketLot.objects.select_for_update().get(pk=lot.pk)
    lot.remaining += 1
    lot.save(update_fields=["remaining"])
    _move(wallet, 1, TicketMovement.Reason.REFUND, registration=registration, lot=lot)


def _entry_movement(registration: Registration) -> TicketMovement | None:
    return (
        TicketMovement.objects.filter(
            registration=registration, reason=TicketMovement.Reason.TOURNAMENT_ENTRY
        )
        .select_related("lot__payment")
        .order_by("-pk")
        .first()
    )


# --- Part du bar sur les tickets de pack utilisés (DECISIONS D8) --------------------------
@transaction.atomic
def pay_venue_for_ticket_entries(tournament: Tournament) -> int:
    """Tournoi terminé : le bar reçoit sa part de la valeur de chaque ticket de pack utilisé.

    Versé à la fin du tournoi (pas à l'inscription) : une désinscription ou une annulation
    ne déclenche jamais de reversement à reprendre. Idempotent. Renvoie le nombre créé."""
    created = 0
    registrations = tournament.registrations.filter(
        status=Registration.Status.CONFIRMED, payment_method=Registration.PaymentMethod.TICKET
    )
    for registration in registrations:
        entry = _entry_movement(registration)
        lot = entry.lot if entry else None
        if lot is None or lot.payment is None or lot.unit_value_cents <= 0:
            continue  # ticket offert : aucun encaissement à partager
        if lot.payment.status != Payment.Status.PAID:
            continue  # pack remboursé ou contesté
        created += _venue_share(
            tournament, registration, lot.payment, lot.unit_value_cents, SaleType.PACK_TICKET_USE
        )
    return created


def _venue_share(tournament, registration, payment, value_cents: int, rule: str) -> bool:
    """Reverse au bar sa part de `value_cents`, sans dépasser sa part du paiement source."""
    split = payments.compute_split(value_cents, rule)
    ceiling = payments.compute_split(payment.amount_cents, rule).venue
    already = sum(
        payment.transfers.filter(beneficiary=Transfer.Beneficiary.VENUE)
        .exclude(status=Transfer.Status.REVERSED)
        .values_list("amount_cents", flat=True)
    )
    transfer = payments.create_transfer(
        payment,
        beneficiary=Transfer.Beneficiary.VENUE,
        recipient=tournament.venue.owner,
        amount_cents=min(split.venue, max(ceiling - already, 0)),
        registration=registration,
    )
    return transfer is not None


@transaction.atomic
def pay_venue_for_subscription_entries(tournament: Tournament) -> int:
    """Tournoi terminé : le bar reçoit sa part de la valeur d'un tournoi d'abonnement
    (prix mensuel ÷ tournois inclus) pour chaque abonné venu jouer. Abonnement offert : rien."""
    created = 0
    registrations = tournament.registrations.filter(
        status=Registration.Status.CONFIRMED,
        payment_method=Registration.PaymentMethod.SUBSCRIPTION,
    ).select_related("player")
    for registration in registrations:
        # Facture d'abonnement payée qui couvre la date du tournoi (la plus récente avant)
        payment = (
            Payment.objects.filter(
                user=registration.player,
                sale_type=SaleType.SUBSCRIPTION,
                status=Payment.Status.PAID,
                paid_at__lte=tournament.starts_at,
                subscription__isnull=False,
            )
            .select_related("subscription__plan")
            .order_by("-paid_at")
            .first()
        )
        if payment is None:
            continue
        plan = payment.subscription.plan
        value = plan.monthly_price_cents // max(plan.tournaments_per_month, 1)
        created += _venue_share(
            tournament, registration, payment, value, SaleType.SUBSCRIPTION_TOURNAMENT
        )
    return created


@transaction.atomic
def grant_tickets(user, count: int, note: str = "") -> None:
    if count <= 0:
        raise TicketError("Le nombre de tickets offerts doit être positif.")
    wallet = _locked_wallet(user)
    _credit(wallet, count, TicketMovement.Reason.ADMIN_GRANT, note=note[:255])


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
    lots = list(TicketLot.objects.select_for_update().filter(payment=payment))
    used = sum(lot.quantity - lot.remaining for lot in lots)
    if used or wallet.balance < total:
        raise payments.RefundError("Le joueur a déjà utilisé des tickets de ce pack.")
    for lot in lots:
        lot.remaining = 0
        lot.save(update_fields=["remaining"])
    wallet.purchased_total = max(wallet.purchased_total - payment.ticket_pack.tickets, 0)
    _move(wallet, -total, TicketMovement.Reason.PACK_REFUND, payment=payment)
