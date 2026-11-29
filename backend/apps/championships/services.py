"""Phases finales de saison : championnats de ville et Tournoi des Légendes.

Règles (validées par Salah, voir DECISIONS.md D34–D37) :
- championnat de ville : les 12 meilleurs Elo de la saison parmi les joueurs ayant joué
  une partie classée dans un bar de la ville ;
- Tournoi des Légendes : les champions de bar de la saison ; le vainqueur devient
  « Joueur légendaire » et joue gratuitement les Légendes de la saison suivante ;
- inscription payante comme un tournoi normal ; l'admin choisit le bar et la date.
"""

from dataclasses import dataclass
from datetime import datetime

from django.db import transaction
from django.utils import timezone

from apps.loyalty.services import BAR_CHAMPION_BADGE, award, crown_bar_champions
from apps.notifications import services as notifications
from apps.notifications.models import Notification
from apps.ratings.models import PlayerRating, Season
from apps.ratings.services import leaderboard
from apps.tournaments.models import Tournament
from apps.tournaments.services import standings
from apps.venues.models import Venue

from .models import CITY_QUALIFIERS, Qualification, SeasonFinal

LEGENDARY_BADGE = "legendary-player"


class ChampionshipError(Exception):
    """Erreur métier affichée telle quelle à l'admin."""


@dataclass
class Qualifier:
    player: object
    reason: str
    rating: int
    rank: int | None = None
    venue: Venue | None = None
    free_entry: bool = False


# --- Qualifiés -------------------------------------------------------------------------
def city_qualifiers(season: Season, city: str) -> list[Qualifier]:
    rows = leaderboard(season=season, city=city)[:CITY_QUALIFIERS]
    return [
        Qualifier(player=row.user, reason=Qualification.Reason.CITY_TOP, rating=row.rating, rank=i)
        for i, row in enumerate(rows, start=1)
    ]


def previous_season(season: Season) -> Season | None:
    return Season.objects.filter(ends_on__lt=season.starts_on).order_by("-starts_on").first()


def title_holder(season: Season):
    """Vainqueur des Légendes de la saison précédente (invité gratuitement), ou None."""
    before = previous_season(season)
    if before is None:
        return None
    final = (
        SeasonFinal.objects.filter(season=before, kind=SeasonFinal.Kind.LEGENDS)
        .select_related("winner")
        .first()
    )
    return final.winner if final and final.winner and final.winner.is_active else None


def legends_qualifiers(season: Season) -> list[Qualifier]:
    from apps.loyalty.models import UserBadge

    crown_bar_champions(season)  # idempotent : les titres manquants sont attribués
    ratings = dict(PlayerRating.objects.values_list("user_id", "rating"))
    qualifiers: dict[int, Qualifier] = {}
    holder = title_holder(season)
    if holder:
        qualifiers[holder.pk] = Qualifier(
            player=holder,
            reason=Qualification.Reason.TITLE_HOLDER,
            rating=ratings.get(holder.pk, 0),
            free_entry=True,
        )
    champions = (
        UserBadge.objects.filter(
            badge__code=BAR_CHAMPION_BADGE, season=season, user__is_active=True
        )
        .select_related("user", "venue")
        .order_by("pk")
    )
    for title in champions:
        if title.user_id in qualifiers:
            continue  # champion de plusieurs bars, ou déjà tenant du titre
        qualifiers[title.user_id] = Qualifier(
            player=title.user,
            reason=Qualification.Reason.BAR_CHAMPION,
            rating=ratings.get(title.user_id, 0),
            venue=title.venue,
        )
    return sorted(qualifiers.values(), key=lambda q: (-q.rating, q.player.pk))


def qualifiers_for(kind: str, season: Season, city: str = "") -> list[Qualifier]:
    if kind == SeasonFinal.Kind.CITY_CHAMPIONSHIP:
        return city_qualifiers(season, city)
    return legends_qualifiers(season)


# --- Création ---------------------------------------------------------------------------
def check_final(
    *, kind: str, season: Season, city: str, venue: Venue, starts_at: datetime
) -> list[Qualifier]:
    """Vérifie une phase finale avant sa création et renvoie ses qualifiés.

    Appelée par le formulaire admin et par `open_final` : mêmes règles partout."""
    if season.ends_on >= timezone.localdate():
        raise ChampionshipError("La saison n'est pas terminée : les qualifiés ne sont pas connus.")
    if kind == SeasonFinal.Kind.CITY_CHAMPIONSHIP:
        if not city:
            raise ChampionshipError("Indique la ville du championnat.")
        if venue.city.strip().lower() != city.lower():
            raise ChampionshipError("Le bar choisi doit se trouver dans la ville du championnat.")
    elif city:
        raise ChampionshipError("Le Tournoi des Légendes n'est pas rattaché à une ville.")
    if venue.status != Venue.Status.ACTIVE:
        raise ChampionshipError("Ce bar n'est pas actif.")
    if starts_at <= timezone.now():
        raise ChampionshipError("La date du tournoi doit être dans le futur.")
    if SeasonFinal.objects.filter(season=season, kind=kind, city__iexact=city).exists():
        raise ChampionshipError("Cette phase finale existe déjà pour cette saison.")
    qualifiers = qualifiers_for(kind, season, city)
    if len(qualifiers) < 2:
        raise ChampionshipError("Il faut au moins 2 joueurs qualifiés pour ouvrir cette phase.")
    return qualifiers


def default_title(kind: str, season: Season, city: str) -> str:
    if kind == SeasonFinal.Kind.CITY_CHAMPIONSHIP:
        return f"Championnat de {city} — {season.name}"
    return f"Tournoi des Légendes — {season.name}"


@transaction.atomic
def open_final(
    final: SeasonFinal,
    *,
    venue: Venue,
    starts_at: datetime,
    organizer,
    ticket_price_cents: int,
    time_control: str = "5+3",
) -> SeasonFinal:
    """Crée le tournoi réservé aux qualifiés, enregistre les qualifiés et les invite.

    `final` est une phase finale non enregistrée (type, saison, ville renseignés)."""
    final.city = final.city.strip() if final.kind == SeasonFinal.Kind.CITY_CHAMPIONSHIP else ""
    qualifiers = check_final(
        kind=final.kind, season=final.season, city=final.city, venue=venue, starts_at=starts_at
    )

    final.tournament = Tournament.objects.create(
        venue=venue,
        organizer=organizer,
        title=default_title(final.kind, final.season, final.city),
        description=(
            f"{final.get_kind_display()} réservé aux joueurs qualifiés "
            f"à l'issue de la {final.season.name.lower()}."
        ),
        starts_at=starts_at,
        max_players=len(qualifiers),
        ticket_price_cents=ticket_price_cents,
        time_control=time_control,
        status=Tournament.Status.PUBLISHED,
        venue_approved=True,  # choisi par l'admin
    )
    final.save()
    for q in qualifiers:
        qualification = Qualification.objects.create(
            final=final,
            player=q.player,
            reason=q.reason,
            rank=q.rank,
            rating=q.rating,
            venue=q.venue,
            free_entry=q.free_entry,
        )
        invite(qualification)
    return final


def invite(qualification: Qualification) -> None:
    t = qualification.final.tournament
    offer = " Ton inscription est offerte." if qualification.free_entry else ""
    when = timezone.localtime(t.starts_at).strftime("%d/%m/%Y à %Hh%M")
    notifications.notify(
        qualification.player,
        kind=Notification.Kind.QUALIFICATION,
        title="Tu es qualifié !",
        body=(
            f"{qualification.get_reason_display()} : tu es qualifié pour « {t.title} », "
            f"le {when} au {t.venue.name}, {t.venue.city}. "
            f"Réserve ta place.{offer}"
        ),
        url=f"tournois/{t.slug}",
        dedupe_key=f"qualification:{qualification.pk}",
    )


# --- Fin de la phase finale -----------------------------------------------------------------
@transaction.atomic
def on_tournament_finished(tournament: Tournament) -> None:
    final = SeasonFinal.objects.select_for_update().filter(tournament=tournament).first()
    if final is None or final.winner_id:
        return
    rows = standings(tournament)
    if not rows:
        return
    final.winner_id = rows[0]["player_id"]
    final.save(update_fields=["winner"])
    if final.kind == SeasonFinal.Kind.LEGENDS:
        award(final.winner, LEGENDARY_BADGE, season=final.season)
