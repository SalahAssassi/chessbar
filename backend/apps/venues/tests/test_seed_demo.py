from io import StringIO

from django.core.management import CommandError, call_command
from django.test import TestCase

from apps.tournaments.models import Tournament
from apps.venues.models import Venue


class SeedDemoTests(TestCase):
    def test_refused_outside_debug(self):
        with self.assertRaises(CommandError):
            call_command("seed_demo", stdout=StringIO())

    def test_idempotent(self):
        call_command("seed_demo", "--force", stdout=StringIO())
        call_command("seed_demo", "--force", stdout=StringIO())
        self.assertEqual(Venue.objects.count(), 8)
        self.assertEqual(Tournament.objects.count(), 16)
