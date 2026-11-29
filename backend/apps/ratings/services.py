"""Elo interne, saisons, classements et statistiques des joueurs."""

from datetime import date
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import transaction
from django.db.models import Count, F, Q

from apps.tournaments.models import Game

from .models import DEFAULT_RATING, PlayerRating, RatingChange, Season, TournamentWeather

LOCAL_TZ = ZoneInfo(settings.TIME_ZONE)
SCORES = {
    Game.Result.WHITE_WINS: (Decimal("1"), Decimal("0")),
    Game.Result.BLACK_WINS: (Decimal("0"), Decimal("1")),
    Game.Result.DRAW: (Decimal("0.5"), Decimal("0.5")),
}
MONTHS = [
    "janv.",
    "févr.",
    "mars",
    "avr.",
    "mai",
    "juin",
    "juil.",
    "août",
    "sept.",
    "oct.",
    "nov.",
    "déc.",
]


# --- Saisons ---------------------------------------------------------------------
def season_for(day: date) -> Season:
    """Saison contenant `day` ; créée selon la règle janvier–juin / juillet–décembre."""
    season = Season.objects.filter(starts_on__lte=day, ends_on__gte=day).first()
    if season:
        return season
    first_half = day.month <= 6
    start = date(day.year, 1 if first_half else 7, 1)
    end = date(day.year, 6, 30) if first_half else date(day.year, 12, 31)
    label = f"{MONTHS[start.month - 1]}–{MONTHS[end.month - 1]}"
    season, _ = Season.objects.get_or_create(
        starts_on=start,
        defaults={"ends_on": end, "name": f"Saison {day.year} ({label})"},
    )
    return season


# --- Elo -------------------------------------------------------------------------
def k_factor(rating: PlayerRating) -> int:
    """Façon FIDE : 40 pour les 30 premières parties, 10 au-delà de 2400, sinon 20."""
    if rating.games_played < 30:
        return 40
    if rating.peak_rating >= 2400:
        return 10
    return 20


def expected_score(rating: int, opponent: int) -> float:
    return 1 / (1 + 10 ** ((opponent - rating) / 400))


def _locked(user) -> PlayerRating:
    PlayerRating.objects.get_or_create(user=user)
    return PlayerRating.objects.select_for_update().get(user=user)


def _revert(game: Game) -> None:
    """Annule l'effet d'un résultat corrigé (on retire la variation enregistrée)."""
    for change in RatingChange.objects.filter(game=game).select_related("user"):
        rating = _locked(change.user)
        rating.rating -= change.delta
        rating.games_played = max(rating.games_played - 1, 0)
        rating.save(update_fields=["rating", "games_played", "updated_at"])
        change.delete()


@transaction.atomic
def apply_game(game: Game) -> None:
    """Met à jour l'Elo des deux joueurs. Rejouable : un résultat corrigé remplace l'ancien."""
    _revert(game)
    if game.black_id is None or game.result not in SCORES:
        return  # exempt ou partie non jouée : pas d'Elo
    tournament = game.round.tournament
    # Verrouillage dans un ordre stable (identifiant croissant) : pas d'interblocage
    locked = {u.pk: _locked(u) for u in sorted((game.white, game.black), key=lambda u: u.pk)}
    white, black = locked[game.white_id], locked[game.black_id]
    white_score, black_score = SCORES[game.result]
    season = season_for(tournament.starts_at.astimezone(LOCAL_TZ).date())

    before = {"W": white.rating, "B": black.rating}
    for color, me, opponent_rating, score, opponent in (
        ("W", white, before["B"], white_score, game.black),
        ("B", black, before["W"], black_score, game.white),
    ):
        expected = expected_score(before[color], opponent_rating)
        new_rating = round(before[color] + k_factor(me) * (float(score) - expected))
        RatingChange.objects.create(
            game=game,
            user=me.user,
            season=season,
            venue=tournament.venue,
            color=color,
            score=score,
            opponent=opponent,
            opponent_rating=opponent_rating,
            rating_before=before[color],
            rating_after=new_rating,
            played_at=tournament.starts_at,
        )
        me.rating = new_rating
        me.peak_rating = max(me.peak_rating, new_rating)
        me.games_played += 1
        me.save(update_fields=["rating", "peak_rating", "games_played", "updated_at"])


# --- Classements -------------------------------------------------------------------
def leaderboard(*, season: Season | None = None, city: str = "", venue_slug: str = ""):
    """Joueurs classés par Elo. Filtrer par saison / ville / bar = avoir joué une partie
    classée dans ce périmètre."""
    scope = Q()
    if season:
        scope &= Q(user__rating_changes__season=season)
    if city:
        scope &= Q(user__rating_changes__venue__city__iexact=city)
    if venue_slug:
        scope &= Q(user__rating_changes__venue__slug=venue_slug)
    qs = PlayerRating.objects.filter(user__is_active=True).select_related("user")
    if scope:
        qs = qs.filter(scope).annotate(scope_games=Count("user__rating_changes", filter=scope))
    else:
        qs = qs.filter(games_played__gt=0).annotate(scope_games=F("games_played"))
    return qs.order_by("-rating", "-scope_games", "user_id").distinct()


# --- Statistiques d'un joueur --------------------------------------------------------
def _pct(part: int, total: int) -> float:
    return round(100 * part / total, 1) if total else 0.0


def player_stats(user) -> dict:
    rating = PlayerRating.objects.filter(user=user).first()
    changes = RatingChange.objects.filter(user=user)

    def summary(qs) -> dict:
        agg = qs.aggregate(
            games=Count("pk"),
            wins=Count("pk", filter=Q(score=1)),
            draws=Count("pk", filter=Q(score=Decimal("0.5"))),
            losses=Count("pk", filter=Q(score=0)),
        )
        agg["win_rate"] = _pct(agg["wins"], agg["games"])
        return agg

    best_win = (
        changes.filter(score=1).select_related("opponent").order_by("-opponent_rating").first()
    )
    frequent = (
        changes.values("opponent")
        .annotate(games=Count("pk"))
        .order_by("-games", "opponent")
        .first()
    )
    frequent_opponent = None
    if frequent:
        opponent = type(user).objects.get(pk=frequent["opponent"])
        frequent_opponent = {"name": opponent.public_name, "games": frequent["games"]}

    # Résultats selon la météo au bar le jour du tournoi (cahier des charges : « météo »)
    by_weather = []
    for category, label in TournamentWeather.Category.choices:
        row = summary(changes.filter(game__round__tournament__weather__category=category))
        if row["games"]:
            by_weather.append({"category": category, "label": label, **row})

    history = [
        {"played_at": c.played_at, "rating": c.rating_after}
        for c in changes.order_by("-played_at", "-pk")[:50]
    ][::-1]
    return {
        "name": user.public_name,
        "public_id": user.public_id,
        "rating": rating.rating if rating else DEFAULT_RATING,
        "peak_rating": rating.peak_rating if rating else DEFAULT_RATING,
        "overall": summary(changes),
        "as_white": summary(changes.filter(color="W")),
        "as_black": summary(changes.filter(color="B")),
        "tournaments": changes.values("game__round__tournament").distinct().count(),
        "strongest_win": (
            {"name": best_win.opponent.public_name, "rating": best_win.opponent_rating}
            if best_win
            else None
        ),
        "most_frequent_opponent": frequent_opponent,
        "by_weather": by_weather,
        "history": history,
    }
