"""Météo au bar à l'heure du tournoi, via Open-Meteo (sans clé en local).

Usage commercial : Open-Meteo exige un abonnement ; renseigner OPEN_METEO_API_KEY pour
utiliser les serveurs clients. Seules les coordonnées du bar sont envoyées (aucune donnée
personnelle).
"""

import json
import logging
import urllib.error
import urllib.parse
import urllib.request
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.utils import timezone

from apps.tournaments.models import Tournament

from .models import TournamentWeather

logger = logging.getLogger(__name__)
FORECAST_URL = "https://{host}api.open-meteo.com/v1/forecast"
ARCHIVE_URL = "https://{host}archive-api.open-meteo.com/v1/archive"
# L'API « forecast » couvre les derniers mois ; au-delà, l'archive (publiée avec quelques
# jours de délai)
FORECAST_WINDOW = timedelta(days=60)

# Codes météo WMO → catégorie affichée au joueur
CATEGORIES = [
    ({0, 1}, TournamentWeather.Category.SUNNY),
    ({2, 3}, TournamentWeather.Category.CLOUDY),
    ({45, 48}, TournamentWeather.Category.FOG),
    ({51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82}, TournamentWeather.Category.RAIN),
    ({71, 73, 75, 77, 85, 86}, TournamentWeather.Category.SNOW),
    ({95, 96, 99}, TournamentWeather.Category.STORM),
]


class WeatherUnavailable(Exception):
    """Météo introuvable pour l'instant (service injoignable, données pas encore publiées)."""


def category_for(code: int) -> str:
    for codes, category in CATEGORIES:
        if code in codes:
            return category
    return TournamentWeather.Category.CLOUDY


def weather_url(tournament: Tournament) -> str:
    local = timezone.localtime(tournament.starts_at)
    recent = timezone.now() - tournament.starts_at < FORECAST_WINDOW
    key = settings.OPEN_METEO_API_KEY
    base = (FORECAST_URL if recent else ARCHIVE_URL).format(host="customer-" if key else "")
    params = {
        "latitude": str(tournament.venue.latitude),
        "longitude": str(tournament.venue.longitude),
        "hourly": "weather_code,temperature_2m",
        "start_date": local.date().isoformat(),
        "end_date": local.date().isoformat(),
        "timezone": settings.TIME_ZONE,
    }
    if key:
        params["apikey"] = key
    return f"{base}?{urllib.parse.urlencode(params)}"


def fetch(url: str) -> dict:
    try:
        with urllib.request.urlopen(url, timeout=10) as res:  # URL https construite ci-dessus
            return json.load(res)
    except (urllib.error.URLError, TimeoutError, ValueError) as exc:
        raise WeatherUnavailable(str(exc)) from exc


def record_weather(tournament: Tournament) -> TournamentWeather | None:
    """Enregistre la météo du tournoi (une seule fois). None si le bar n'a pas de coordonnées."""
    existing = TournamentWeather.objects.filter(tournament=tournament).first()
    if existing:
        return existing
    venue = tournament.venue
    if venue.latitude is None or venue.longitude is None:
        return None
    hourly = fetch(weather_url(tournament)).get("hourly") or {}
    hour = timezone.localtime(tournament.starts_at).hour
    try:
        code = hourly["weather_code"][hour]
        temperature = hourly["temperature_2m"][hour]
    except (KeyError, IndexError, TypeError) as exc:
        raise WeatherUnavailable("Réponse Open-Meteo incomplète") from exc
    if code is None or temperature is None:
        raise WeatherUnavailable("Données pas encore publiées")
    weather, _ = TournamentWeather.objects.get_or_create(
        tournament=tournament,
        defaults={
            "weather_code": code,
            "category": category_for(code),
            "temperature_c": Decimal(str(temperature)).quantize(Decimal("0.1")),
        },
    )
    return weather


def backfill(limit: int = 50) -> int:
    """Tournois terminés sans météo (service indisponible à la fin) : on réessaie."""
    missing = (
        Tournament.objects.filter(
            status=Tournament.Status.FINISHED,
            weather__isnull=True,
            venue__latitude__isnull=False,
            venue__longitude__isnull=False,
        )
        .select_related("venue")
        .order_by("-starts_at")[:limit]
    )
    done = 0
    for tournament in missing:
        try:
            done += record_weather(tournament) is not None
        except WeatherUnavailable as exc:
            logger.info("Météo indisponible pour le tournoi %s : %s", tournament.pk, exc)
    return done
