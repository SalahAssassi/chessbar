from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.venues.models import Venue


class VenueApiTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user(
            email="bar@test.fr", password="Motdepasse123!", role=User.Role.VENUE_OWNER
        )
        self.client = APIClient()

    def test_slug_unique(self):
        a = Venue.objects.create(
            owner=self.owner, name="Le Fou", address="1 rue", city="Paris", postal_code="75001"
        )
        b = Venue.objects.create(
            owner=self.owner, name="Le Fou", address="2 rue", city="Paris", postal_code="75002"
        )
        self.assertEqual(a.slug, "le-fou-paris")
        self.assertEqual(b.slug, "le-fou-paris-2")

    def test_public_list_shows_only_active(self):
        Venue.objects.create(
            owner=self.owner,
            name="Actif",
            address="x",
            city="Lyon",
            postal_code="69001",
            status=Venue.Status.ACTIVE,
        )
        Venue.objects.create(
            owner=self.owner, name="En attente", address="x", city="Lyon", postal_code="69001"
        )
        res = self.client.get("/api/v1/venues/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual([v["name"] for v in res.json()["results"]], ["Actif"])

    def test_owner_creates_venue_pending(self):
        self.client.force_authenticate(self.owner)
        res = self.client.post(
            "/api/v1/venues/",
            {
                "name": "Échec & Mat",
                "address": "3 rue",
                "city": "Nice",
                "postal_code": "06000",
            },
        )
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.json()["status"], "pending")
        self.assertEqual(Venue.objects.get().owner, self.owner)
