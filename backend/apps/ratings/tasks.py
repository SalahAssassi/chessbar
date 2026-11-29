from celery import shared_task
from django.conf import settings

from apps.tournaments.models import Tournament

from . import weather


@shared_task(autoretry_for=(weather.WeatherUnavailable,), retry_backoff=60, max_retries=5)
def record_tournament_weather(tournament_id: int) -> None:
    if not settings.WEATHER_ENABLED:
        return
    tournament = Tournament.objects.select_related("venue").filter(pk=tournament_id).first()
    if tournament:
        weather.record_weather(tournament)


@shared_task
def backfill_weather() -> int:
    return weather.backfill() if settings.WEATHER_ENABLED else 0
