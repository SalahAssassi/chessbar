import json
from unittest import mock

from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.accounts import security
from apps.accounts.models import AdminOTPDevice, AuditLog, User
from apps.notifications.models import DeviceToken, Notification

RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"  # « 12345678901234567890 » en base32


class TotpTests(TestCase):
    def test_rfc6238_vector(self):
        # RFC 6238, annexe B : T = 59 s → 94287082 (on garde les 6 derniers chiffres)
        self.assertEqual(security.current_code(RFC_SECRET, at=59), "287082")

    def test_code_cannot_be_replayed(self):
        secret = security.new_secret()
        step = security.verify(secret, security.current_code(secret), None)
        self.assertIsNotNone(step)
        self.assertIsNone(security.verify(secret, security.current_code(secret), step))
        self.assertIsNone(security.verify(secret, "abc123", None))


@override_settings(ADMIN_2FA_REQUIRED=True)
class AdminTwoFactorTests(TestCase):
    def setUp(self):
        cache.clear()
        self.staff = User.objects.create_superuser("admin@test.fr", "Motdepasse-2026!")
        self.client.force_login(self.staff)

    def code(self):
        return security.current_code(AdminOTPDevice.objects.get(user=self.staff).secret)

    def test_admin_requires_2fa_setup_then_code(self):
        res = self.client.get("/admin/")
        self.assertRedirects(res, "/admin/2fa/?next=%2Fadmin%2F", fetch_redirect_response=False)
        setup = self.client.get("/admin/2fa/")
        self.assertContains(setup, "otpauth://totp/")

        wrong = self.client.post("/admin/2fa/", {"code": "000000", "next": "/admin/"})
        self.assertContains(wrong, "Code incorrect")
        self.assertTrue(AuditLog.objects.filter(action=AuditLog.Action.OTP_FAILED).exists())

        ok = self.client.post("/admin/2fa/", {"code": self.code(), "next": "/admin/"})
        self.assertRedirects(ok, "/admin/", fetch_redirect_response=False)
        self.assertEqual(self.client.get("/admin/").status_code, 200)
        self.assertIsNotNone(AdminOTPDevice.objects.get().confirmed_at)
        self.assertTrue(AuditLog.objects.filter(action=AuditLog.Action.OTP_ENABLED).exists())

    def test_new_session_asks_again(self):
        self.client.post("/admin/2fa/", {"code": self.code_after_setup()})
        self.client.logout()
        self.client.force_login(self.staff)
        self.assertEqual(self.client.get("/admin/").status_code, 302)

    def code_after_setup(self):
        self.client.get("/admin/2fa/")
        return self.code()

    def test_lockout_after_five_failures(self):
        self.client.get("/admin/2fa/")
        for _ in range(5):
            self.client.post("/admin/2fa/", {"code": "000000"})
        res = self.client.post("/admin/2fa/", {"code": self.code()})
        self.assertContains(res, "réessaie dans 10 minutes")

    def test_next_cannot_redirect_elsewhere(self):
        self.client.get("/admin/2fa/")
        res = self.client.post("/admin/2fa/", {"code": self.code(), "next": "https://evil.example"})
        self.assertRedirects(res, "/admin/", fetch_redirect_response=False)

    def test_api_is_not_affected(self):
        api = APIClient()
        api.force_authenticate(self.staff)
        self.assertEqual(api.get("/api/v1/accounts/me/").status_code, 200)


class AuditTests(TestCase):
    def setUp(self):
        cache.clear()
        User.objects.create_superuser("admin@test.fr", "Motdepasse-2026!")

    def test_admin_logins_are_audited(self):
        self.client.post("/admin/login/", {"username": "admin@test.fr", "password": "faux"})
        failed = AuditLog.objects.get(action=AuditLog.Action.ADMIN_LOGIN_FAILED)
        self.assertEqual(failed.target, "admin@test.fr")
        self.client.post(
            "/admin/login/", {"username": "admin@test.fr", "password": "Motdepasse-2026!"}
        )
        self.assertTrue(AuditLog.objects.filter(action=AuditLog.Action.ADMIN_LOGIN).exists())

    def test_audit_log_is_read_only(self):
        self.client.force_login(User.objects.get())
        res = self.client.get("/admin/accounts/auditlog/add/")
        self.assertEqual(res.status_code, 403)


class DashboardTests(TestCase):
    def test_dashboard_and_stats_api(self):
        admin_user = User.objects.create_superuser("admin@test.fr", "x")
        self.client.force_login(admin_user)
        page = self.client.get("/admin/dashboard/")
        self.assertContains(page, "Joueurs actifs")
        self.assertContains(self.client.get("/admin/"), "Tableau de bord de la plateforme")
        api = APIClient()
        api.force_authenticate(admin_user)
        self.assertIn("active_players", api.get("/api/v1/accounts/admin/stats/").data)
        player = User.objects.create_user("j@test.fr", "x")
        api.force_authenticate(player)
        self.assertEqual(api.get("/api/v1/accounts/admin/stats/").status_code, 403)


class GdprTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = User.objects.create_user(
            "ada@test.fr", "Echiquier-2026!", first_name="Ada", city="Paris"
        )
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_export_contains_personal_data(self):
        self.assertEqual(APIClient().get("/api/v1/accounts/me/export/").status_code, 401)
        res = self.client.get("/api/v1/accounts/me/export/")
        self.assertEqual(res.status_code, 200)
        self.assertIn("attachment", res["Content-Disposition"])
        data = json.loads(res.content)
        self.assertEqual(data["profile"]["email"], "ada@test.fr")
        for key in ("payments", "tournament_registrations", "subscriptions", "notifications"):
            self.assertIn(key, data)
        self.assertTrue(AuditLog.objects.filter(action=AuditLog.Action.GDPR_EXPORT).exists())

    def test_deletion_removes_contact_data(self):
        DeviceToken.objects.create(user=self.user, token="tok")
        Notification.objects.create(user=self.user, kind="reminder", title="t", body="b")
        res = self.client.delete(
            "/api/v1/accounts/me/", {"password": "Echiquier-2026!"}, format="json"
        )
        self.assertEqual(res.status_code, 204)
        self.assertFalse(DeviceToken.objects.exists())
        self.assertFalse(Notification.objects.exists())
        log = AuditLog.objects.get(action=AuditLog.Action.ACCOUNT_DELETED)
        self.assertEqual(log.actor, self.user)


class AdminSmokeWith2FATests(TestCase):
    @override_settings(ADMIN_2FA_REQUIRED=True)
    def test_otp_device_admin_renders(self):
        admin_user = User.objects.create_superuser("admin@test.fr", "x")
        self.client.force_login(admin_user)
        session = self.client.session
        session["admin_otp_user"] = admin_user.pk
        session.save()
        with mock.patch("apps.accounts.security.is_locked", return_value=False):
            res = self.client.get("/admin/accounts/adminotpdevice/")
        self.assertEqual(res.status_code, 200)
