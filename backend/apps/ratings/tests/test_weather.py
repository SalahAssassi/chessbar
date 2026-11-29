"""Météo du tournoi (Open-Meteo simulé) et statistiques des joueurs selon la météo."""

import urllib.parse
from datetime import timedelta
from decimal import Decimal
from unittest import mock

from django.test import override_settings
from django.utils import timezone

from apps.ratings import tasks, weather
from apps.ratings.models import TournamentWeather
from apps.ratings.tests.test_ratings import RatingFlowBase
from apps.tournaments.models import Game, Tournament


def hourly(code: int, temperature: float) -> dict:
    return {"hourly": {"weather_code": [code] * 24, "temperature_2m": [temperature] * 24}}


@override_settings(WEATHER_ENABLED=True)
class WeatherTests(RatingFlowBase):
    def setUp(self):
        super().setUp()
        self.paris.latitude, self.paris.longitude = Decimal("48.8566"), Decimal("2.3522")
        self.paris.save()

    def finished(self, venue=None, days_ago=2):
        return Tournament.objects.create(
            venue=venue or self.paris,
            organizer=self.organizer,
            title="Blitz",
            starts_at=timezone.now() - timedelta(days=days_ago),
            status=Tournament.Status.FINISHED,
        )

    def test_category_from_wmo_code(self):
        cases = {0: "sunny", 3: "cloudy", 45: "fog", 63: "rain", 73: "snow", 95: "storm"}
        for code, category in cases.items():
            self.assertEqual(weather.category_for(code), category)

    def test_records_weather_at_tournament_hour(self):
        tournament = self.finished()
        with mock.patch.object(weather, "fetch", return_value=hourly(61, 8.24)) as fetch:
            record = weather.record_weather(tournament)
            weather.record_weather(tournament)  # déjà enregistrée : pas de second appel
        self.assertEqual(fetch.call_count, 1)
        self.assertEqual(record.category, TournamentWeather.Category.RAIN)
        self.assertEqual(record.temperature_c, Decimal("8.2"))
        query = urllib.parse.parse_qs(urllib.parse.urlparse(fetch.call_args.args[0]).query)
        self.assertEqual(query["latitude"], ["48.8566"])
        self.assertNotIn("apikey", query)  # aucune donnée personnelle, pas de clé en local

    @override_settings(OPEN_METEO_API_KEY="cle-test")
    def test_commercial_key_uses_customer_servers_and_archive_for_old_tournaments(self):
        url = weather.weather_url(self.finished(days_ago=200))
        self.assertTrue(url.startswith("https://customer-archive-api.open-meteo.com/"))
        self.assertIn("apikey=cle-test", url)

    def test_venue_without_coordinates_is_skipped(self):
        with mock.patch.object(weather, "fetch") as fetch:
            self.assertIsNone(weather.record_weather(self.finished(venue=self.lyon)))
        fetch.assert_not_called()

    def test_unavailable_service_is_retried_by_backfill(self):
        tournament = self.finished()
        with mock.patch.object(weather, "fetch", side_effect=weather.WeatherUnavailable("down")):
            self.assertEqual(weather.backfill(), 0)
        with mock.patch.object(weather, "fetch", return_value=hourly(0, 21)):
            self.assertEqual(tasks.backfill_weather(), 1)
        self.assertEqual(tournament.weather.category, TournamentWeather.Category.SUNNY)

    def test_incomplete_answer_raises(self):
        with (
            mock.patch.object(weather, "fetch", return_value={"hourly": {}}),
            self.assertRaises(weather.WeatherUnavailable),
        ):
            weather.record_weather(self.finished())

    @override_settings(WEATHER_ENABLED=False)
    def test_disabled_does_nothing(self):
        tournament = self.finished()
        with mock.patch.object(weather, "fetch") as fetch:
            tasks.record_tournament_weather(tournament.pk)
            self.assertEqual(tasks.backfill_weather(), 0)
        fetch.assert_not_called()

    def test_finishing_a_tournament_fetches_weather_and_feeds_stats(self):
        a, b = self.players[:2]
        tournament = self.play([a, b])
        with (
            mock.patch.object(weather, "fetch", return_value=hourly(71, -1.5)),
            self.captureOnCommitCallbacks(execute=True),
        ):
            self.result(Game.objects.get(round__tournament=tournament), "1-0")
        tournament.refresh_from_db()
        self.assertEqual(tournament.status, Tournament.Status.FINISHED)
        self.assertEqual(tournament.weather.category, TournamentWeather.Category.SNOW)

        stats = self.client.get(f"/api/v1/ratings/players/{a.public_id}/").json()
        self.assertEqual(len(stats["by_weather"]), 1)
        row = stats["by_weather"][0]
        self.assertEqual((row["category"], row["label"], row["games"]), ("snow", "Neige", 1))
