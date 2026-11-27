from datetime import timedelta

from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import AuditLog, OrganizerApplication, User
from apps.tournaments.models import Tournament
from apps.venues.models import Venue

TOURNAMENTS = "/api/v1/tournaments/"


class VenueApprovalTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.owner = User.objects.create_user("bar@test.fr", "x", role=User.Role.VENUE_OWNER)
        self.other_owner = User.objects.create_user("bar2@test.fr", "x", role=User.Role.VENUE_OWNER)
        self.venue = self.make_venue(self.owner, "Le Fou")
        self.other_venue = self.make_venue(self.other_owner, "La Tour")
        self.organizer = User.objects.create_user("orga@test.fr", "x", role=User.Role.ORGANIZER)

    def make_venue(self, owner, name):
        return Venue.objects.create(
            owner=owner,
            name=name,
            address="x",
            city="Paris",
            postal_code="75011",
            status=Venue.Status.ACTIVE,
        )

    def payload(self, venue, **extra):
        return {
            "title": "Blitz",
            "venue_id": venue.pk,
            "starts_at": (timezone.now() + timedelta(days=5)).isoformat(),
            "ticket_price_cents": 500,
            **extra,
        }

    def create(self, user, venue, **extra):
        self.client.force_authenticate(user)
        return self.client.post(TOURNAMENTS, self.payload(venue, **extra), format="json")

    def test_organizer_cannot_publish_without_bar_approval(self):
        res = self.create(self.organizer, self.venue, status="published")
        self.assertEqual(res.status_code, 400)
        self.assertIn("valider", res.data["detail"])

    def test_bar_approves_then_organizer_publishes(self):
        res = self.create(self.organizer, self.venue)
        self.assertEqual(res.status_code, 201, res.data)
        self.assertFalse(res.data["venue_approved"])
        slug = res.data["slug"]

        self.client.force_authenticate(self.other_owner)
        self.assertEqual(self.client.post(f"{TOURNAMENTS}{slug}/approve/").status_code, 404)

        self.client.force_authenticate(self.owner)
        pending = self.client.get(TOURNAMENTS, {"venue_approved": "false"}).data["results"]
        self.assertEqual([t["slug"] for t in pending], [slug])
        self.assertEqual(self.client.post(f"{TOURNAMENTS}{slug}/approve/").status_code, 200)

        self.client.force_authenticate(self.organizer)
        res = self.client.patch(f"{TOURNAMENTS}{slug}/", {"status": "published"}, format="json")
        self.assertEqual(res.status_code, 200, res.data)

    def test_bar_rejects_tournament(self):
        slug = self.create(self.organizer, self.venue).data["slug"]
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.post(f"{TOURNAMENTS}{slug}/reject/").status_code, 200)
        self.assertEqual(Tournament.objects.get().status, Tournament.Status.CANCELLED)

    def test_bar_owner_publishes_own_tournaments_directly(self):
        res = self.create(self.owner, self.venue, status="published")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertTrue(res.data["venue_approved"])

    def test_moving_to_another_bar_needs_new_approval(self):
        slug = self.create(self.owner, self.venue, status="published").data["slug"]
        res = self.client.patch(
            f"{TOURNAMENTS}{slug}/", {"venue_id": self.other_venue.pk}, format="json"
        )
        self.assertEqual(res.status_code, 400)

    def test_status_cannot_skip_the_tournament_flow(self):
        slug = self.create(self.owner, self.venue, status="published").data["slug"]
        for status in ("ongoing", "finished"):
            res = self.client.patch(f"{TOURNAMENTS}{slug}/", {"status": status}, format="json")
            self.assertEqual(res.status_code, 400, status)
        Tournament.objects.filter(slug=slug).update(status=Tournament.Status.FINISHED)
        res = self.client.patch(f"{TOURNAMENTS}{slug}/", {"status": "draft"}, format="json")
        self.assertEqual(res.status_code, 400)


class OrganizerApplicationTests(TestCase):
    URL = "/api/v1/accounts/organizer-application/"

    def setUp(self):
        cache.clear()
        self.player = User.objects.create_user("joueur@test.fr", "x")
        self.client = APIClient()
        self.client.force_authenticate(self.player)

    def apply(self, **extra):
        data = {
            "kind": "ambassador",
            "legal_status": "individual",
            "city": "Lille",
            "motivation": "J'anime déjà un club.",
            **extra,
        }
        return self.client.post(self.URL, data, format="json")

    def test_apply_once_then_admin_approves(self):
        self.assertEqual(self.apply().status_code, 201)
        dup = self.apply()
        self.assertEqual(dup.status_code, 400)
        self.assertIn("en cours", dup.data["detail"])

        admin_user = User.objects.create_superuser("admin@test.fr", "x")
        self.client.force_login(admin_user)
        application = OrganizerApplication.objects.get()
        self.client.post(
            "/admin/accounts/organizerapplication/",
            {"action": "approve", "_selected_action": [application.pk]},
        )
        self.player.refresh_from_db()
        self.assertEqual(self.player.role, User.Role.ORGANIZER)
        self.assertTrue(
            AuditLog.objects.filter(action=AuditLog.Action.APPLICATION_REVIEWED).exists()
        )

    def test_company_requires_valid_siret(self):
        res = self.apply(legal_status="company", kind="franchise")
        self.assertEqual(res.status_code, 400)
        self.assertIn("siret", res.data["errors"])
        res = self.apply(legal_status="company", kind="franchise", siret="12345")
        self.assertEqual(res.status_code, 400)
        res = self.apply(legal_status="company", kind="franchise", siret="123 456 789")
        self.assertEqual(res.status_code, 201)

    def test_requires_authentication(self):
        self.assertEqual(APIClient().post(self.URL, {}).status_code, 401)


class WidgetTests(TestCase):
    def setUp(self):
        cache.clear()
        owner = User.objects.create_user("bar@test.fr", "x", role=User.Role.VENUE_OWNER)
        self.venue = Venue.objects.create(
            owner=owner,
            name="Le Fou",
            address="x",
            city="Paris",
            postal_code="75011",
            status=Venue.Status.ACTIVE,
        )
        Tournament.objects.create(
            venue=self.venue,
            organizer=owner,
            title="Rapide du jeudi",
            starts_at=timezone.now() + timedelta(days=2),
            status=Tournament.Status.PUBLISHED,
        )

    def test_widget_is_embeddable(self):
        res = self.client.get(f"/widget/bars/{self.venue.slug}/?theme=light")
        self.assertEqual(res.status_code, 200)
        self.assertContains(res, "Rapide du jeudi")
        self.assertContains(res, 'class="light"')
        self.assertNotIn("X-Frame-Options", res.headers)

    def test_inactive_venue_has_no_widget(self):
        self.venue.status = Venue.Status.SUSPENDED
        self.venue.save()
        self.assertEqual(self.client.get(f"/widget/bars/{self.venue.slug}/").status_code, 404)


class MyRegistrationTests(TestCase):
    def setUp(self):
        owner = User.objects.create_user("bar@test.fr", "x", role=User.Role.VENUE_OWNER)
        venue = Venue.objects.create(
            owner=owner,
            name="Le Fou",
            address="x",
            city="Paris",
            postal_code="75011",
            status=Venue.Status.ACTIVE,
        )
        self.tournament = Tournament.objects.create(
            venue=venue,
            organizer=owner,
            title="Blitz",
            ticket_price_cents=0,
            starts_at=timezone.now() + timedelta(days=2),
            status=Tournament.Status.PUBLISHED,
        )
        self.player = User.objects.create_user("joueur@test.fr", "x")
        self.client = APIClient()
        self.url = f"/api/v1/tournaments/{self.tournament.slug}/my-registration/"

    def test_my_registration_lifecycle(self):
        self.assertEqual(self.client.get(self.url).status_code, 401)
        self.client.force_authenticate(self.player)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.client.post(f"/api/v1/tournaments/{self.tournament.slug}/register/")
        data = self.client.get(self.url).data
        self.assertEqual((data["status"], data["payment_method"]), ("confirmed", "free"))
        self.client.post(f"/api/v1/tournaments/{self.tournament.slug}/unregister/")
        self.assertEqual(self.client.get(self.url).status_code, 404)


class PersonalListsTests(TestCase):
    def setUp(self):
        self.owner = User.objects.create_user("bar@test.fr", "x", role=User.Role.VENUE_OWNER)
        self.venue = Venue.objects.create(
            owner=self.owner,
            name="Le Fou",
            address="x",
            city="Paris",
            postal_code="75011",
            status=Venue.Status.PENDING,
        )
        self.organizer = User.objects.create_user("orga@test.fr", "x", role=User.Role.ORGANIZER)
        self.player = User.objects.create_user("joueur@test.fr", "x")
        self.tournament = Tournament.objects.create(
            venue=self.venue,
            organizer=self.organizer,
            title="Blitz",
            ticket_price_cents=0,
            starts_at=timezone.now() + timedelta(days=2),
            status=Tournament.Status.DRAFT,
        )
        self.client = APIClient()

    def test_my_registrations(self):
        from apps.tournaments.models import Registration

        Registration.objects.create(
            tournament=self.tournament, player=self.player, status=Registration.Status.CONFIRMED
        )
        other = User.objects.create_user("autre@test.fr", "x")
        self.client.force_authenticate(other)
        self.assertEqual(self.client.get(f"{TOURNAMENTS}registrations/").data["count"], 0)
        self.client.force_authenticate(self.player)
        data = self.client.get(f"{TOURNAMENTS}registrations/").data
        self.assertEqual(data["results"][0]["tournament"]["slug"], self.tournament.slug)

    def test_organized_includes_drafts(self):
        self.client.force_authenticate(self.organizer)
        data = self.client.get(f"{TOURNAMENTS}organized/").data
        self.assertEqual([t["status"] for t in data["results"]], ["draft"])
        self.client.force_authenticate(self.player)
        self.assertEqual(self.client.get(f"{TOURNAMENTS}organized/").data["count"], 0)

    def test_my_venues_include_pending(self):
        self.client.force_authenticate(self.owner)
        data = self.client.get("/api/v1/venues/mine/").data
        self.assertEqual([(v["slug"], v["status"]) for v in data], [(self.venue.slug, "pending")])
        self.assertEqual(APIClient().get("/api/v1/venues/mine/").status_code, 401)
