from datetime import datetime, timedelta
from decimal import Decimal

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.tournaments.models import Tournament
from apps.venues.models import Venue

URL = "/api/v1/venues/"


def at(day: str, hour: int = 20) -> datetime:
    return timezone.make_aware(datetime.fromisoformat(f"{day}T{hour:02d}:00"))


class VenueListFilterTests(TestCase):
    """Filtres de la liste publique : ville et « a un tournoi dans la période »."""

    def setUp(self):
        self.owner = User.objects.create_user("bar@test.fr", "x", role=User.Role.VENUE_OWNER)
        self.fou = self.venue("Le Fou", "Paris")
        self.tour = self.venue("La Tour", "Lyon")
        self.roi = self.venue("Le Roi", "Paris")
        self.sans_gps = self.venue("Sans GPS", "Paris", geolocated=False)
        self.tournament(self.fou, at("2027-03-10"))
        self.tournament(self.tour, at("2027-03-12"), status=Tournament.Status.ONGOING)
        self.tournament(self.roi, at("2027-03-11"), status=Tournament.Status.DRAFT)
        self.tournament(self.roi, at("2027-03-11", 18), status=Tournament.Status.CANCELLED)
        self.tournament(self.roi, at("2027-03-11", 17), status=Tournament.Status.FINISHED)
        self.tournament(self.sans_gps, at("2027-04-02"))
        self.client = APIClient()

    def venue(self, name, city, geolocated=True):
        return Venue.objects.create(
            owner=self.owner, name=name, address="x", city=city, postal_code="75000",
            latitude=Decimal("48.86") if geolocated else None,
            longitude=Decimal("2.35") if geolocated else None, status=Venue.Status.ACTIVE,
        )  # fmt: skip

    def tournament(self, venue, starts_at, status=Tournament.Status.PUBLISHED):
        Tournament.objects.create(
            venue=venue, organizer=self.owner, title="T", starts_at=starts_at, status=status
        )

    def names(self, **params):
        res = self.client.get(URL, params)
        self.assertEqual(res.status_code, 200, res.content)
        return [v["name"] for v in res.json()["results"]]

    def test_without_filter_lists_every_active_venue_including_ungeolocated(self):
        self.assertEqual(self.names(), ["La Tour", "Le Fou", "Le Roi", "Sans GPS"])

    def test_city_is_case_insensitive(self):
        self.assertEqual(self.names(city="paris"), ["Le Fou", "Le Roi", "Sans GPS"])

    def test_period_keeps_venues_with_published_or_ongoing_tournament(self):
        names = self.names(
            has_tournament_between_from="2027-03-01", has_tournament_between_to="2027-03-31"
        )
        self.assertEqual(names, ["La Tour", "Le Fou"])  # draft / annulé / terminé exclus

    def test_period_bounds_are_inclusive_days(self):
        self.assertEqual(
            self.names(
                has_tournament_between_from="2027-03-10", has_tournament_between_to="2027-03-10"
            ),
            ["Le Fou"],
        )

    def test_open_ended_period(self):
        self.assertEqual(self.names(has_tournament_between_from="2027-04-01"), ["Sans GPS"])
        self.assertEqual(self.names(has_tournament_between_to="2027-03-11"), ["Le Fou"])

    def test_period_combines_with_city(self):
        names = self.names(
            city="Paris",
            has_tournament_between_from="2027-03-01",
            has_tournament_between_to="2027-04-30",
        )
        self.assertEqual(names, ["Le Fou", "Sans GPS"])

    def test_venue_with_several_matching_tournaments_is_listed_once(self):
        self.tournament(self.fou, at("2027-03-20"))
        self.assertEqual(
            self.names(has_tournament_between_from="2027-03-01"), ["La Tour", "Le Fou", "Sans GPS"]
        )

    def test_inverted_period_is_rejected(self):
        res = self.client.get(
            URL,
            {
                "has_tournament_between_from": "2027-03-31",
                "has_tournament_between_to": "2027-03-01",
            },
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("has_tournament_between", res.json()["errors"])

    def test_invalid_date_is_rejected(self):
        res = self.client.get(URL, {"has_tournament_between_from": "demain"})
        self.assertEqual(res.status_code, 400)

    def test_pending_venue_never_listed(self):
        self.fou.status = Venue.Status.PENDING
        self.fou.save()
        self.assertEqual(
            self.names(has_tournament_between_from="2027-03-01"), ["La Tour", "Sans GPS"]
        )


class TournamentStatusInFilterTests(TestCase):
    def test_status_in_returns_published_and_ongoing_sorted(self):
        owner = User.objects.create_user("o@test.fr", "x", role=User.Role.VENUE_OWNER)
        venue = Venue.objects.create(
            owner=owner, name="Le Fou", address="x", city="Paris", postal_code="75000",
            status=Venue.Status.ACTIVE,
        )  # fmt: skip
        now = timezone.now()
        for title, delta, status in [
            ("B", 5, Tournament.Status.PUBLISHED),
            ("A", 2, Tournament.Status.ONGOING),
            ("Brouillon", 1, Tournament.Status.DRAFT),
            ("Passé", -2, Tournament.Status.PUBLISHED),
        ]:
            Tournament.objects.create(
                venue=venue, organizer=owner, title=title,
                starts_at=now + timedelta(days=delta), status=status,
            )  # fmt: skip
        res = APIClient().get(
            "/api/v1/tournaments/",
            {
                "venue__slug": venue.slug,
                "status__in": "published,ongoing",
                "starts_at__gte": now.isoformat(),
            },
        )
        self.assertEqual(res.status_code, 200, res.content)
        self.assertEqual([t["title"] for t in res.json()["results"]], ["A", "B"])


class VenueListCountAndPrivacyTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user("bar@test.fr", "x", role=User.Role.VENUE_OWNER)
        self.venue = Venue.objects.create(
            owner=self.owner, name="Le Fou", address="x", city="Paris", postal_code="75000",
            status=Venue.Status.ACTIVE, siret="12345678901234", avg_spend_per_player_cents=900,
        )  # fmt: skip
        now = timezone.now()
        for delta, status in [
            (3, Tournament.Status.PUBLISHED),  # compte
            (-1, Tournament.Status.ONGOING),  # commencé hier, en cours : compte
            (-3, Tournament.Status.PUBLISHED),  # date passée : ne compte pas
            (5, Tournament.Status.DRAFT),
            (-7, Tournament.Status.FINISHED),
            (8, Tournament.Status.CANCELLED),
        ]:
            Tournament.objects.create(
                venue=self.venue, organizer=self.owner, title="T",
                starts_at=now + timedelta(days=delta), status=status,
            )  # fmt: skip

    def test_list_counts_published_upcoming_and_ongoing_tournaments(self):
        [row] = APIClient().get(URL).json()["results"]
        self.assertEqual(row["upcoming_tournaments"], 2)

    def test_public_list_hides_management_data(self):
        [row] = APIClient().get(URL).json()["results"]
        self.assertNotIn("siret", row)
        self.assertNotIn("avg_spend_per_player_cents", row)

    def test_owner_sees_management_data_in_list(self):
        client = APIClient()
        client.force_authenticate(self.owner)
        [row] = client.get(URL).json()["results"]
        self.assertEqual(row["avg_spend_per_player_cents"], 900)
