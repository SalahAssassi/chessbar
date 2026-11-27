from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import User

REGISTER = "/api/v1/accounts/register/"
TOKEN = "/api/v1/auth/token/"
ME = "/api/v1/accounts/me/"
PASSWORD = "/api/v1/accounts/me/password/"
STRONG = "Echiquier-2026!"


def payload(**overrides):
    data = {
        "email": "Alice@Example.fr",
        "password": STRONG,
        "first_name": "Alice",
        "last_name": "Martin",
        "city": "Paris",
        "accept_terms": True,
    }
    data.update(overrides)
    return data


class RegisterTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()

    def test_register_player_and_login(self):
        res = self.client.post(REGISTER, payload(), format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["email"], "alice@example.fr")
        self.assertEqual(res.data["role"], User.Role.PLAYER)
        self.assertIsNotNone(res.data["accepted_terms_at"])
        self.assertNotIn("password", res.data)

        login = self.client.post(
            TOKEN, {"email": "ALICE@example.fr", "password": STRONG}, format="json"
        )
        self.assertEqual(login.status_code, 200)
        self.assertIn("access", login.data)

    def test_register_requires_terms(self):
        res = self.client.post(REGISTER, payload(accept_terms=False), format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("accept_terms", res.data["errors"])
        self.assertIn("CGU", res.data["detail"])

    def test_register_rejects_duplicate_email_case_insensitive(self):
        self.client.post(REGISTER, payload(), format="json")
        res = self.client.post(REGISTER, payload(email="alice@EXAMPLE.fr"), format="json")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["detail"], "Un compte existe déjà avec cet email.")

    def test_register_rejects_weak_password(self):
        res = self.client.post(REGISTER, payload(password="1234"), format="json")
        self.assertEqual(res.status_code, 400)
        self.assertIn("detail", res.data)

    def test_cannot_self_assign_privileged_role(self):
        for role in (User.Role.ADMIN, User.Role.ORGANIZER, User.Role.COACH):
            res = self.client.post(
                REGISTER, payload(email=f"{role}@x.fr", role=role), format="json"
            )
            self.assertEqual(res.status_code, 400, role)
        self.assertFalse(User.objects.filter(role=User.Role.ADMIN).exists())

    def test_venue_owner_can_register(self):
        res = self.client.post(REGISTER, payload(role=User.Role.VENUE_OWNER), format="json")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["role"], User.Role.VENUE_OWNER)

    def test_register_is_throttled(self):
        for i in range(10):
            self.client.post(REGISTER, payload(email=f"u{i}@x.fr"), format="json")
        res = self.client.post(REGISTER, payload(email="u99@x.fr"), format="json")
        self.assertEqual(res.status_code, 429)
        self.assertIn("detail", res.data)


class MeTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(
            email="bob@x.fr", password=STRONG, first_name="Bob", city="Lyon"
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_requires_authentication(self):
        res = APIClient().get(ME)
        self.assertEqual(res.status_code, 401)

    def test_get_and_update_profile(self):
        res = self.client.get(ME)
        self.assertEqual(res.data["email"], "bob@x.fr")
        res = self.client.patch(ME, {"city": "Lille", "role": "admin"}, format="json")
        self.assertEqual(res.status_code, 200)
        self.user.refresh_from_db()
        self.assertEqual(self.user.city, "Lille")
        self.assertEqual(self.user.role, User.Role.PLAYER)  # rôle en lecture seule

    def test_change_password(self):
        res = self.client.post(
            PASSWORD, {"current_password": "faux", "new_password": "Nouveau-2026!"}, format="json"
        )
        self.assertEqual(res.status_code, 400)
        res = self.client.post(
            PASSWORD, {"current_password": STRONG, "new_password": "Nouveau-2026!"}, format="json"
        )
        self.assertEqual(res.status_code, 204)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("Nouveau-2026!"))

    def test_delete_account_requires_password(self):
        res = self.client.delete(ME, {"password": "faux"}, format="json")
        self.assertEqual(res.status_code, 400)
        self.user.refresh_from_db()
        self.assertTrue(self.user.is_active)

    def test_delete_account_anonymizes(self):
        res = self.client.delete(ME, {"password": STRONG}, format="json")
        self.assertEqual(res.status_code, 204)
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_active)
        self.assertIsNotNone(self.user.deleted_at)
        self.assertTrue(self.user.email.endswith("@deleted.invalid"))
        self.assertEqual((self.user.first_name, self.user.city), ("", ""))
        self.assertFalse(self.user.has_usable_password())
        login = APIClient().post(TOKEN, {"email": "bob@x.fr", "password": STRONG}, format="json")
        self.assertEqual(login.status_code, 401)


class ErrorFormatTests(TestCase):
    def test_not_found_is_in_french(self):
        res = APIClient().get("/api/v1/tournaments/inexistant/")
        self.assertEqual(res.status_code, 404)
        self.assertEqual(res.data, {"detail": "Élément introuvable."})


class PaginationTests(TestCase):
    def test_client_chooses_page_size_within_limit(self):
        owner = User.objects.create_user("bar@test.fr", "x", role=User.Role.VENUE_OWNER)
        from apps.venues.models import Venue

        for i in range(3):
            Venue.objects.create(
                owner=owner,
                name=f"Bar {i}",
                address="x",
                city="Paris",
                postal_code="75000",
                status=Venue.Status.ACTIVE,
            )
        res = APIClient().get("/api/v1/venues/?page_size=2")
        self.assertEqual((res.data["count"], len(res.data["results"])), (3, 2))
        from config.pagination import StandardPagination

        self.assertEqual(StandardPagination.max_page_size, 100)
