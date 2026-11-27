import json
import urllib.error
from datetime import timedelta
from unittest import mock

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from django.core import mail
from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.notifications import push, services
from apps.notifications.models import Campaign, DeviceToken, Notification
from apps.ticketing.models import Subscription, SubscriptionPlan
from apps.ticketing.subscriptions import expire_gift_subscriptions
from apps.tournaments.models import Registration, Tournament
from apps.tournaments.services import register_player
from apps.venues.models import Venue

_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
SERVICE_ACCOUNT = json.dumps(
    {
        "client_email": "fcm@chessbar.iam.gserviceaccount.com",
        "private_key": _KEY.private_bytes(
            serialization.Encoding.PEM,
            serialization.PrivateFormat.PKCS8,
            serialization.NoEncryption(),
        ).decode(),
    }
)
FCM = {"FCM_PROJECT_ID": "chessbar-test", "FCM_SERVICE_ACCOUNT_JSON": SERVICE_ACCOUNT}


class NotificationBase(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        owner = User.objects.create_user("bar@test.fr", "x", role=User.Role.VENUE_OWNER)
        self.venue = Venue.objects.create(
            owner=owner,
            name="Le Fou",
            address="1 rue du Roi",
            city="Paris",
            postal_code="75011",
            status=Venue.Status.ACTIVE,
        )
        self.organizer = User.objects.create_user("orga@test.fr", "x", role=User.Role.ORGANIZER)
        self.player = User.objects.create_user(
            "joueur@test.fr", "x", first_name="Ada", city="Paris", marketing_opt_in=True
        )

    def tournament(self, in_hours=48, price=0):
        return Tournament.objects.create(
            venue=self.venue,
            organizer=self.organizer,
            title="Blitz du mardi",
            starts_at=timezone.now() + timedelta(hours=in_hours),
            max_players=10,
            ticket_price_cents=price,
            status=Tournament.Status.PUBLISHED,
        )

    def run_commit(self, fn, *args):
        with self.captureOnCommitCallbacks(execute=True):
            return fn(*args)


class TransactionalTests(NotificationBase):
    def test_registration_confirmation_email(self):
        t = self.tournament()
        self.run_commit(register_player, t, self.player)
        notification = Notification.objects.get(kind=Notification.Kind.REGISTRATION)
        self.assertIsNotNone(notification.emailed_at)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("Inscription confirmée", mail.outbox[0].subject)
        self.assertIn("1 rue du Roi", mail.outbox[0].body)
        self.assertIn(f"/tournois/{t.slug}", mail.outbox[0].body)
        self.assertNotIn("désinscrire", mail.outbox[0].body)  # transactionnel

    def test_pending_card_registration_sends_nothing(self):
        t = self.tournament(price=500)
        self.run_commit(
            lambda: register_player(t, self.player, payment_method=Registration.PaymentMethod.CARD)
        )
        self.assertEqual(len(mail.outbox), 0)

    def test_reminder_sent_once_within_24_hours(self):
        soon, later = self.tournament(in_hours=10), self.tournament(in_hours=30)
        for t in (soon, later):
            Registration.objects.create(
                tournament=t, player=self.player, status=Registration.Status.CONFIRMED
            )
        self.assertEqual(self.run_commit(services.send_reminders), 1)
        self.assertEqual(self.run_commit(services.send_reminders), 0)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("Rappel", mail.outbox[0].body)

    def test_inactive_user_gets_nothing(self):
        self.player.is_active = False
        self.player.save()
        t = self.tournament(in_hours=5)
        Registration.objects.create(
            tournament=t, player=self.player, status=Registration.Status.CONFIRMED
        )
        self.assertEqual(self.run_commit(services.send_reminders), 0)

    def test_gift_expiry_notifies(self):
        plan = SubscriptionPlan.objects.get(months=1)
        Subscription.objects.create(
            user=self.player,
            plan=plan,
            status=Subscription.Status.ACTIVE,
            is_gift=True,
            current_period_end=timezone.now() - timedelta(minutes=1),
        )
        self.run_commit(expire_gift_subscriptions)
        self.assertTrue(
            Notification.objects.filter(kind=Notification.Kind.SUBSCRIPTION_ENDED).exists()
        )
        self.assertIn("abonnement", mail.outbox[0].subject.lower())


class CampaignTests(NotificationBase):
    def setUp(self):
        super().setUp()
        User.objects.create_user("lyon@test.fr", "x", city="Lyon", marketing_opt_in=True)
        User.objects.create_user("refus@test.fr", "x", city="Paris", marketing_opt_in=False)

    def campaign(self, **extra):
        return Campaign.objects.create(
            title="Nouvelle saison", body="Les inscriptions ouvrent !", **extra
        )

    def test_only_opted_in_users_receive_campaigns(self):
        campaign = self.campaign()
        self.assertEqual(self.run_commit(services.send_campaign, campaign.pk), 2)
        recipients = sorted(m.to[0] for m in mail.outbox)
        self.assertEqual(recipients, ["joueur@test.fr", "lyon@test.fr"])
        self.assertIn("desinscription?token=", mail.outbox[0].body)
        campaign.refresh_from_db()
        self.assertEqual((campaign.status, campaign.recipients_count), ("sent", 2))
        self.assertEqual(self.run_commit(services.send_campaign, campaign.pk), 0)

    def test_city_targeting_and_push_only(self):
        campaign = self.campaign(city="paris", send_email=False)
        self.assertEqual(self.run_commit(services.send_campaign, campaign.pk), 1)
        self.assertEqual(len(mail.outbox), 0)  # push seulement
        self.assertEqual(Notification.objects.get().user, self.player)

    def test_scheduled_campaigns(self):
        due = self.campaign(
            status=Campaign.Status.SCHEDULED, scheduled_at=timezone.now() - timedelta(minutes=1)
        )
        future = self.campaign(
            status=Campaign.Status.SCHEDULED, scheduled_at=timezone.now() + timedelta(days=1)
        )
        self.run_commit(services.send_due_campaigns)
        due.refresh_from_db()
        future.refresh_from_db()
        self.assertEqual((due.status, future.status), ("sent", "scheduled"))

    def test_unsubscribe_link(self):
        token = services.unsubscribe_url(self.player).split("token=")[1]
        res = APIClient().post("/api/v1/notifications/unsubscribe/", {"token": token})
        self.assertEqual(res.status_code, 200)
        self.player.refresh_from_db()
        self.assertFalse(self.player.marketing_opt_in)
        bad = APIClient().post("/api/v1/notifications/unsubscribe/", {"token": token + "x"})
        self.assertEqual(bad.status_code, 400)

    def test_admin_send_now(self):
        campaign = self.campaign()
        admin_user = User.objects.create_superuser("admin@test.fr", "x")
        self.client.force_login(admin_user)
        with self.captureOnCommitCallbacks(execute=True):
            self.client.post(
                "/admin/notifications/campaign/",
                {"action": "send_now", "_selected_action": [campaign.pk]},
            )
        campaign.refresh_from_db()
        self.assertEqual(campaign.status, Campaign.Status.SENT)


@override_settings(**FCM)
class PushTests(NotificationBase):
    def setUp(self):
        super().setUp()
        self.device = DeviceToken.objects.create(user=self.player, token="tok-1")

    def fake_post(self, url, data, headers):
        if "oauth2" in url:
            return {"access_token": "ya29.token", "expires_in": 3600}
        self.sent.append((url, json.loads(data), headers))
        return {"name": "projects/chessbar-test/messages/1"}

    def test_push_sent_with_oauth_token(self):
        self.sent = []
        with mock.patch.object(push, "_post", side_effect=self.fake_post):
            self.run_commit(
                lambda: services.notify(
                    self.player, kind="reminder", title="T", body="B", url="tournois/x"
                )
            )
        url, body, headers = self.sent[0]
        self.assertIn("/projects/chessbar-test/messages:send", url)
        self.assertEqual(body["message"]["token"], "tok-1")
        self.assertEqual(headers["Authorization"], "Bearer ya29.token")
        self.assertIsNotNone(Notification.objects.get().pushed_at)

    def test_invalid_device_token_is_removed(self):
        def failing(url, data, headers):
            if "oauth2" in url:
                return {"access_token": "ya29.token", "expires_in": 3600}
            raise urllib.error.HTTPError(url, 404, "Not Found", {}, None)

        with mock.patch.object(push, "_post", side_effect=failing):
            self.run_commit(
                lambda: services.notify(self.player, kind="reminder", title="T", body="B")
            )
        self.assertFalse(DeviceToken.objects.exists())
        self.assertEqual(len(mail.outbox), 1)  # l'email part quand même


class InboxApiTests(NotificationBase):
    def setUp(self):
        super().setUp()
        self.other = User.objects.create_user("autre@test.fr", "x")
        for i in range(2):
            Notification.objects.create(user=self.player, kind="reminder", title=f"N{i}", body="b")
        Notification.objects.create(user=self.other, kind="reminder", title="Autre", body="b")
        self.client.force_authenticate(self.player)

    def test_inbox_is_private_and_markable(self):
        self.assertEqual(APIClient().get("/api/v1/notifications/inbox/").status_code, 401)
        data = self.client.get("/api/v1/notifications/inbox/").data
        self.assertEqual(data["count"], 2)
        self.assertEqual(self.client.get("/api/v1/notifications/inbox/unread/").data["unread"], 2)
        other_id = Notification.objects.get(user=self.other).pk
        self.client.post(f"/api/v1/notifications/inbox/{other_id}/read/")
        self.assertIsNone(Notification.objects.get(pk=other_id).read_at)
        self.client.post("/api/v1/notifications/inbox/read-all/")
        self.assertEqual(self.client.get("/api/v1/notifications/inbox/unread/").data["unread"], 0)

    def test_device_registration_moves_between_accounts(self):
        payload = {"token": "tok-x", "platform": "android"}
        self.assertEqual(
            self.client.post("/api/v1/notifications/devices/", payload).status_code, 201
        )
        self.client.force_authenticate(self.other)
        self.client.post("/api/v1/notifications/devices/", payload)
        self.assertEqual(DeviceToken.objects.get(token="tok-x").user, self.other)
        self.client.delete("/api/v1/notifications/devices/", {"token": "tok-x"}, format="json")
        self.assertFalse(DeviceToken.objects.filter(token="tok-x").exists())
