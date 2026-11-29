"""Logique métier des tournois : inscription, lancement, rondes, résultats, classement."""

from collections import defaultdict

from django.db import transaction

from .models import Game, Registration, Round, Tournament
from .pairing import SwissPlayer, round_robin_schedule, swiss_pairings
from .signals import (
    game_result_recorded,
    registration_cancelled,
    registration_confirmed,
    tournament_finished,
)


class TournamentError(Exception):
    """Erreur métier affichée telle quelle à l'utilisateur."""


# --- Inscription -------------------------------------------------------------
def _entry_is_free(tournament: Tournament, player) -> bool:
    """Phase finale de saison (app championships) : réservée aux qualifiés, et offerte
    au tenant du titre des Légendes. Sinon : gratuit si le prix est nul."""
    final = getattr(tournament, "season_final", None)
    if final is None:
        return tournament.ticket_price_cents == 0
    qualification = final.qualifications.filter(player=player).first()
    if qualification is None:
        raise TournamentError("Ce tournoi est réservé aux joueurs qualifiés.")
    return tournament.ticket_price_cents == 0 or qualification.free_entry


@transaction.atomic
def register_player(
    tournament: Tournament, player, *, payment_method: str = Registration.PaymentMethod.FREE
) -> Registration:
    """Inscrit un joueur.

    - tournoi gratuit : `FREE`, confirmé tout de suite ;
    - tournoi payant : `CARD` réserve la place en attendant Stripe ; `TICKET` et
      `SUBSCRIPTION` confirment tout de suite (le ticket est débité par l'appelant).
    """
    tournament = Tournament.objects.select_for_update().get(pk=tournament.pk)
    is_free = _entry_is_free(tournament, player)
    if is_free and payment_method != Registration.PaymentMethod.FREE:
        raise TournamentError("Ton inscription est gratuite : inscris-toi directement.")
    if not is_free and payment_method == Registration.PaymentMethod.FREE:
        raise TournamentError("Ce tournoi est payant : choisis un moyen de paiement.")
    existing = Registration.objects.filter(tournament=tournament, player=player).first()
    if existing and existing.status != Registration.Status.CANCELLED:
        raise TournamentError("Tu es déjà inscrit à ce tournoi.")
    if not tournament.registration_open:
        raise TournamentError("Les inscriptions sont fermées ou le tournoi est complet.")

    # Carte → confirmé par le webhook Stripe ; sinon confirmé directement
    status = (
        Registration.Status.PENDING_PAYMENT
        if payment_method == Registration.PaymentMethod.CARD
        else Registration.Status.CONFIRMED
    )
    if existing:
        existing.status = status
        existing.payment_method = payment_method
        existing.save(update_fields=["status", "payment_method"])
        registration = existing
    else:
        registration = Registration.objects.create(
            tournament=tournament, player=player, status=status, payment_method=payment_method
        )
    if registration.status == Registration.Status.CONFIRMED:
        registration_confirmed.send(sender=Registration, registration=registration)
    return registration


@transaction.atomic
def cancel_registration(tournament: Tournament, player) -> Registration:
    if tournament.status != Tournament.Status.PUBLISHED:
        raise TournamentError("Impossible de se désinscrire : le tournoi a commencé.")
    registration = (
        Registration.objects.select_for_update()
        .filter(tournament=tournament, player=player)
        .exclude(status=Registration.Status.CANCELLED)
        .first()
    )
    if registration is None:
        raise TournamentError("Tu n'es pas inscrit à ce tournoi.")
    previous_status = registration.status
    registration.status = Registration.Status.CANCELLED
    registration.save(update_fields=["status"])
    registration_cancelled.send(
        sender=Registration, registration=registration, previous_status=previous_status
    )
    return registration


# --- Déroulement ---------------------------------------------------------------
def _confirmed_players(tournament):
    return [
        r.player
        for r in tournament.registrations.filter(status=Registration.Status.CONFIRMED)
        .select_related("player")
        .order_by("created_at")
    ]


def _create_round(tournament, number, pairings):
    rnd = Round.objects.create(tournament=tournament, number=number)
    for board, (white, black) in enumerate(pairings, start=1):
        Game.objects.create(
            round=rnd,
            board=board,
            white=white,
            black=black,
            result=Game.Result.BYE if black is None else Game.Result.PENDING,
        )
    return rnd


@transaction.atomic
def start_tournament(tournament: Tournament) -> list[Round]:
    if tournament.status != Tournament.Status.PUBLISHED:
        raise TournamentError("Seul un tournoi aux inscriptions ouvertes peut être lancé.")
    players = _confirmed_players(tournament)
    if len(players) < 2:
        raise TournamentError("Il faut au moins 2 joueurs confirmés.")

    fmt = tournament.resolved_format()
    tournament.format = fmt  # on fige le format réellement joué
    tournament.status = Tournament.Status.ONGOING
    tournament.save(update_fields=["format", "status", "updated_at"])

    if fmt == Tournament.Format.ROUND_ROBIN:
        return [
            _create_round(tournament, i, p)
            for i, p in enumerate(round_robin_schedule(players), start=1)
        ]
    return [next_swiss_round(tournament)]


@transaction.atomic
def next_swiss_round(tournament: Tournament) -> Round:
    if tournament.format != Tournament.Format.SWISS:
        raise TournamentError("Les rondes suivantes ne se génèrent qu'en système suisse.")
    last = tournament.rounds.order_by("-number").first()
    if last and not last.is_complete:
        raise TournamentError(f"La ronde {last.number} n'est pas terminée.")
    number = (last.number if last else 0) + 1
    if number > tournament.swiss_rounds:
        raise TournamentError("Toutes les rondes ont été jouées.")

    players = {p.pk: SwissPlayer(id=p.pk) for p in _confirmed_players(tournament)}
    for game in Game.objects.filter(round__tournament=tournament):
        w, b = game.points()
        sw = players.get(game.white_id)
        if sw:
            sw.score += w
            if game.black_id is None:
                sw.had_bye = True
            else:
                sw.opponents.add(game.black_id)
                sw.colors.append("W")
        if game.black_id and game.black_id in players:
            sb = players[game.black_id]
            sb.score += b
            sb.opponents.add(game.white_id)
            sb.colors.append("B")

    pairings = swiss_pairings(list(players.values()))
    users = {u.pk: u for u in _confirmed_players(tournament)}
    return _create_round(
        tournament, number, [(users[w], users[b] if b else None) for w, b in pairings]
    )


@transaction.atomic
def record_result(game: Game, result: str) -> Game:
    if game.black_id is None:
        raise TournamentError("Une partie exempte n'a pas de résultat à saisir.")
    if result not in {Game.Result.WHITE_WINS, Game.Result.BLACK_WINS, Game.Result.DRAW}:
        raise TournamentError("Résultat invalide : 1-0, 0-1 ou 1/2-1/2.")
    tournament = game.round.tournament
    if tournament.status != Tournament.Status.ONGOING:
        raise TournamentError("Le tournoi n'est pas en cours.")
    previous_result = game.result
    game.result = result
    game.save(update_fields=["result"])
    game_result_recorded.send(sender=Game, game=game, previous_result=previous_result)

    # Fin automatique quand toutes les parties de la dernière ronde sont jouées
    all_done = not Game.objects.filter(
        round__tournament=tournament, result=Game.Result.PENDING
    ).exists()
    last_round = (
        tournament.format == Tournament.Format.ROUND_ROBIN
        or tournament.rounds.count() >= tournament.swiss_rounds
    )
    if all_done and last_round:
        tournament.status = Tournament.Status.FINISHED
        tournament.save(update_fields=["status", "updated_at"])
        tournament_finished.send(sender=Tournament, tournament=tournament)
    return game


def standings(tournament: Tournament) -> list[dict]:
    """Classement : points, puis Buchholz (somme des points des adversaires), puis victoires."""
    points, wins, opponents = defaultdict(float), defaultdict(int), defaultdict(list)
    names = {}
    for p in _confirmed_players(tournament):
        points[p.pk]
        names[p.pk] = p.public_name
    for g in Game.objects.filter(round__tournament=tournament).exclude(result=""):
        w, b = g.points()
        points[g.white_id] += w
        if g.black_id:
            points[g.black_id] += b
            opponents[g.white_id].append(g.black_id)
            opponents[g.black_id].append(g.white_id)
            wins[g.white_id] += w == 1
            wins[g.black_id] += b == 1

    rows = [
        {
            "player_id": pid,
            "name": names.get(pid, str(pid)),
            "points": points[pid],
            "buchholz": sum(points[o] for o in opponents[pid]),
            "wins": wins[pid],
        }
        for pid in points
    ]
    rows.sort(key=lambda r: (-r["points"], -r["buchholz"], -r["wins"], r["name"]))
    for rank, row in enumerate(rows, start=1):
        row["rank"] = rank
    return rows


# --- Validation par le bar -------------------------------------------------------------
def venue_approves(user, venue) -> bool:
    """Le bar valide d'office les tournois qu'il organise lui-même (ou l'admin)."""
    return bool(venue) and (user.is_staff or venue.owner_id == user.id)


def approve_by_venue(tournament: Tournament, user) -> Tournament:
    if not venue_approves(user, tournament.venue):
        raise TournamentError("Seul le bar qui accueille le tournoi peut le valider.")
    tournament.venue_approved = True
    tournament.save(update_fields=["venue_approved", "updated_at"])
    return tournament


@transaction.atomic
def reject_by_venue(tournament: Tournament, user) -> Tournament:
    if not venue_approves(user, tournament.venue):
        raise TournamentError("Seul le bar qui accueille le tournoi peut le refuser.")
    if tournament.status not in {Tournament.Status.DRAFT, Tournament.Status.PUBLISHED}:
        raise TournamentError("Ce tournoi a déjà commencé.")
    tournament = cancel_tournament(tournament)
    tournament.venue_approved = False
    tournament.save(update_fields=["venue_approved", "updated_at"])
    return tournament


# --- Annulation ----------------------------------------------------------------------------
@transaction.atomic
def cancel_tournament(tournament: Tournament) -> Tournament:
    """Annule le tournoi et toutes ses inscriptions : tickets rendus, quota d'abonnement
    libéré, paiements par carte signalés pour remboursement, joueurs prévenus."""
    tournament = Tournament.objects.select_for_update().get(pk=tournament.pk)
    if tournament.status == Tournament.Status.FINISHED:
        raise TournamentError("Ce tournoi est terminé : il ne peut plus être annulé.")
    if tournament.status == Tournament.Status.CANCELLED:
        return tournament
    tournament.status = Tournament.Status.CANCELLED
    tournament.save(update_fields=["status", "updated_at"])
    active = (
        Registration.objects.select_for_update()
        .filter(tournament=tournament)
        .exclude(status=Registration.Status.CANCELLED)
        .select_related("player", "tournament__venue")
    )
    for registration in active:
        previous_status = registration.status
        registration.status = Registration.Status.CANCELLED
        registration.save(update_fields=["status"])
        registration_cancelled.send(
            sender=Registration,
            registration=registration,
            previous_status=previous_status,
            tournament_cancelled=True,
        )
    return tournament
