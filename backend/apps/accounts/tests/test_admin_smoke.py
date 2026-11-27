from django.contrib import admin
from django.test import TestCase
from django.urls import reverse

from apps.accounts.models import User


class AdminSmokeTests(TestCase):
    """Chaque page de liste de l'admin s'affiche (détecte les erreurs de configuration)."""

    def test_every_changelist_renders(self):
        superuser = User.objects.create_superuser("admin@test.fr", "Motdepasse123!")
        self.client.force_login(superuser)
        for model in admin.site._registry:
            meta = model._meta
            url = reverse(f"admin:{meta.app_label}_{meta.model_name}_changelist")
            with self.subTest(model=meta.label):
                self.assertEqual(self.client.get(url).status_code, 200)

    def test_admin_requires_staff(self):
        player = User.objects.create_user("joueur@test.fr", "Motdepasse123!")
        self.client.force_login(player)
        res = self.client.get(reverse("admin:payments_payment_changelist"))
        self.assertEqual(res.status_code, 302)
