from datetime import timedelta

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.tournaments.models import Tournament
from apps.venues.models import Venue


class UpcomingFilterTests(TestCase):
    """?upcoming=true : publiés pas encore commencés + en cours, triés par date."""

    def setUp(self):
        owner = User.objects.create_user("o@test.fr", "x", role=User.Role.VENUE_OWNER)
        self.venue = Venue.objects.create(
            owner=owner, name="Le Fou", address="x", city="Paris", postal_code="75000",
            status=Venue.Status.ACTIVE,
        )  # fmt: skip
        now = timezone.now()
        for title, hours, status in [
            ("Demain", 24, Tournament.Status.PUBLISHED),
            ("En cours", -1, Tournament.Status.ONGOING),
            ("Passé non lancé", -48, Tournament.Status.PUBLISHED),
            ("Terminé", -72, Tournament.Status.FINISHED),
            ("Brouillon", 12, Tournament.Status.DRAFT),
            ("Annulé", 36, Tournament.Status.CANCELLED),
        ]:
            Tournament.objects.create(
                venue=self.venue, organizer=owner, title=title,
                starts_at=now + timedelta(hours=hours), status=status,
            )  # fmt: skip

    def titles(self, **params):
        res = APIClient().get("/api/v1/tournaments/", params)
        self.assertEqual(res.status_code, 200, res.content)
        return [t["title"] for t in res.json()["results"]]

    def test_upcoming_includes_ongoing_first_then_future(self):
        self.assertEqual(
            self.titles(upcoming="true", venue__slug=self.venue.slug), ["En cours", "Demain"]
        )

    def test_upcoming_false_returns_the_rest_visible_to_the_public(self):
        self.assertEqual(self.titles(upcoming="false"), ["Terminé", "Passé non lancé"])
