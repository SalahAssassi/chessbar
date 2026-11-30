"""Email insensible à la casse : un compte créé sur mobile (« Simo@test.ma ») marche partout."""

import importlib

from django.core.cache import cache
from django.db import IntegrityError, connection, transaction
from django.db.migrations.executor import MigrationExecutor
from django.test import TestCase, TransactionTestCase
from rest_framework.test import APIClient

from apps.accounts.models import User, normalize_email_address

REGISTER = "/api/v1/accounts/register/"
TOKEN = "/api/v1/auth/token/"
STRONG = "Echiquier-2026!"

migration_0006 = importlib.import_module("apps.accounts.migrations.0006_normalize_emails")


def payload(**overrides):
    data = {
        "email": "Simo@Test.MA  ",
        "password": STRONG,
        "first_name": "Simo",
        "last_name": "Test",
        "accept_terms": True,
    }
    data.update(overrides)
    return data


class EmailCaseApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()

    def login(self, email):
        return self.client.post(TOKEN, {"email": email, "password": STRONG}, format="json")

    def test_register_with_capitals_and_spaces_then_login_in_lowercase(self):
        res = self.client.post(REGISTER, payload(), format="json")
        self.assertEqual(res.status_code, 201, res.data)
        self.assertEqual(res.data["email"], "simo@test.ma")
        self.assertEqual(User.objects.get().email, "simo@test.ma")
        for typed in ("simo@test.ma", "Simo@test.ma", "  SIMO@TEST.MA "):
            with self.subTest(typed=typed):
                res = self.login(typed)
                self.assertEqual(res.status_code, 200, res.data)
                self.assertIn("access", res.data)

    def test_duplicate_with_other_case_is_refused_on_the_email_field(self):
        self.client.post(REGISTER, payload(), format="json")
        res = self.client.post(REGISTER, payload(email="SIMO@test.ma"), format="json")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["detail"], "Un compte existe déjà avec cet email.")
        self.assertEqual(res.data["errors"]["email"], ["Un compte existe déjà avec cet email."])
        self.assertEqual(User.objects.count(), 1)

    def test_legacy_account_stored_with_capitals_can_still_log_in(self):
        user = User.objects.create_user("simo@test.ma", STRONG)
        # Compte créé avant la correction : l'email est resté avec sa majuscule en base
        User.objects.filter(pk=user.pk).update(email="Simo@test.ma")
        self.assertEqual(self.login("simo@test.ma").status_code, 200)
        self.assertEqual(self.login("Simo@test.ma").status_code, 200)

    def test_wrong_password_still_refused(self):
        self.client.post(REGISTER, payload(), format="json")
        res = self.client.post(
            TOKEN, {"email": "simo@test.ma", "password": "mauvais"}, format="json"
        )
        self.assertEqual(res.status_code, 401)


class EmailCaseModelTests(TestCase):
    def test_normalize(self):
        self.assertEqual(normalize_email_address("  Simo@Test.MA "), "simo@test.ma")
        self.assertEqual(normalize_email_address(None), "")

    def test_every_save_normalizes_email_and_username(self):
        user = User.objects.create_user("Bob@Example.FR ", STRONG)
        self.assertEqual((user.email, user.username), ("bob@example.fr", "bob@example.fr"))
        # Modification par l'admin ou le profil
        user.email = "Robert@Example.FR"
        user.save()
        user.refresh_from_db()
        self.assertEqual(user.email, "robert@example.fr")

    def test_database_refuses_two_accounts_differing_only_by_case(self):
        User.objects.create_user("simo@test.ma", STRONG)
        other = User.objects.create_user("autre@test.ma", STRONG)
        with self.assertRaises(IntegrityError), transaction.atomic():
            User.objects.filter(pk=other.pk).update(email="SIMO@test.ma")


class EmailMigrationTests(TransactionTestCase):
    """Migration 0006 : emails existants en minuscules, arrêt net en cas de doublon."""

    before = [("accounts", "0005_organizer_application")]
    after = [("accounts", "0007_email_case_insensitive_unique")]

    def migrate(self, targets):
        executor = MigrationExecutor(connection)
        executor.loader.build_graph()
        executor.migrate(targets)
        return executor.loader.project_state(targets).apps

    def tearDown(self):
        self.migrate(self.after)

    def test_existing_emails_are_lowercased(self):
        old = self.migrate(self.before)
        OldUser = old.get_model("accounts", "User")
        OldUser.objects.create(email="Simo@Test.MA", username="Simo@Test.MA")
        OldUser.objects.create(email="deja@minuscule.fr", username="pseudo")

        self.migrate(self.after)
        self.assertEqual(
            sorted(User.objects.values_list("email", "username")),
            [("deja@minuscule.fr", "pseudo"), ("simo@test.ma", "simo@test.ma")],
        )

    def test_duplicates_stop_the_migration_without_changing_anything(self):
        old = self.migrate(self.before)
        OldUser = old.get_model("accounts", "User")
        a = OldUser.objects.create(email="Simo@test.ma", username="a")
        b = OldUser.objects.create(email="simo@test.ma", username="b")

        with self.assertRaises(migration_0006.DuplicateEmailsError) as caught:
            self.migrate(self.after)
        message = str(caught.exception)
        self.assertIn(f"#{a.pk} « Simo@test.ma »", message)
        self.assertIn(f"#{b.pk} « simo@test.ma »", message)
        self.assertEqual(
            sorted(OldUser.objects.values_list("email", flat=True)),
            ["Simo@test.ma", "simo@test.ma"],
        )
        # Décision humaine simulée : un des deux comptes est supprimé, la migration repasse
        OldUser.objects.filter(pk=a.pk).delete()
