from datetime import timedelta
from decimal import Decimal

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.tournaments.models import Tournament
from apps.venues.models import Venue

URL = "/api/v1/venues/map/"


class VenueMapTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user("bar@test.fr", "x", role=User.Role.VENUE_OWNER)
        self.paris = self.venue("Le Fou", "Paris", 48.86, 2.35)
        self.lyon = self.venue("La Tour", "Lyon", 45.76, 4.83)
        self.venue("Sans GPS", "Paris", None, None)
        self.venue("En attente", "Paris", 48.8, 2.3, status=Venue.Status.PENDING)
        now = timezone.now()
        self.tournament(self.paris, now + timedelta(days=3))
        self.tournament(self.paris, now + timedelta(days=40))
        self.tournament(self.paris, now - timedelta(days=3))  # passé
        self.tournament(self.lyon, now + timedelta(days=5), status=Tournament.Status.DRAFT)

    def venue(self, name, city, lat, lng, status=Venue.Status.ACTIVE):
        return Venue.objects.create(
            owner=self.owner, name=name, address="x", city=city, postal_code="75000",
            latitude=Decimal(str(lat)) if lat is not None else None,
            longitude=Decimal(str(lng)) if lng is not None else None, status=status,
        )  # fmt: skip

    def tournament(self, venue, starts_at, status=Tournament.Status.PUBLISHED):
        Tournament.objects.create(
            venue=venue, organizer=self.owner, title="T", starts_at=starts_at, status=status
        )

    def test_lists_all_active_geolocated_venues_without_pagination(self):
        data = APIClient().get(URL).data
        self.assertIsInstance(data, list)
        self.assertEqual([v["name"] for v in data], ["La Tour", "Le Fou"])
        paris = next(v for v in data if v["slug"] == self.paris.slug)
        self.assertEqual(paris["upcoming_tournaments"], 2)  # ni passé ni brouillon
        self.assertAlmostEqual(paris["latitude"], 48.86)
        self.assertNotIn("siret", paris)

    def test_filters_by_city_and_dates(self):
        self.assertEqual([v["city"] for v in APIClient().get(URL, {"city": "lyon"}).data], ["Lyon"])
        soon = (timezone.now() + timedelta(days=10)).isoformat()
        data = APIClient().get(URL, {"date_to": soon}).data
        self.assertEqual([(v["name"], v["upcoming_tournaments"]) for v in data], [("Le Fou", 1)])

    def test_rejects_inverted_dates(self):
        res = APIClient().get(
            URL, {"date_from": "2030-02-01T00:00:00Z", "date_to": "2030-01-01T00:00:00Z"}
        )
        self.assertEqual(res.status_code, 400)


class VenueVisibilityTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user("bar@test.fr", "x", role=User.Role.VENUE_OWNER)
        self.pending = Venue.objects.create(
            owner=self.owner, name="En attente", address="x", city="Paris", postal_code="75000"
        )

    def test_pending_venue_hidden_from_public(self):
        url = f"/api/v1/venues/{self.pending.slug}/"
        self.assertEqual(APIClient().get(url).status_code, 404)
        client = APIClient()
        client.force_authenticate(self.owner)
        self.assertEqual(client.get(url).status_code, 200)
