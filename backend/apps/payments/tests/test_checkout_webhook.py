import hashlib
import hmac
import json
import time
from datetime import UTC, datetime, timedelta
from unittest import mock

from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.payments import gateway
from apps.payments.models import Payment, StripeEvent, Transfer
from apps.payments.services import execute_transfer
from apps.tournaments.models import Registration, Tournament
from apps.venues.models import Venue

SECRET = "whsec_test_dummy"
WEBHOOK = "/api/v1/payments/webhook/"


def signed(event: dict, secret: str = SECRET) -> tuple[bytes, str]:
    payload = json.dumps(event).encode()
    ts = int(time.time())
    sig = hmac.new(secret.encode(), f"{ts}.".encode() + payload, hashlib.sha256).hexdigest()
    return payload, f"t={ts},v1={sig}"


def fake_session(payment_id: int = 1):
    return gateway.CheckoutSession(
        id=f"cs_test_{payment_id}",
        url=f"https://checkout.stripe.com/c/pay/cs_test_{payment_id}",
        expires_at=datetime.now(tz=UTC) + timedelta(minutes=30),
    )


class PaymentsBase(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.owner = User.objects.create_user(
            "bar@test.fr", "Motdepasse123!", role=User.Role.VENUE_OWNER
        )
        self.venue = Venue.objects.create(
            owner=self.owner,
            name="Le Fou",
            address="x",
            city="Paris",
            postal_code="75011",
            status=Venue.Status.ACTIVE,
        )
        self.organizer = User.objects.create_user(
            "orga@test.fr", "Motdepasse123!", role=User.Role.ORGANIZER
        )
        self.player = User.objects.create_user("joueur@test.fr", "Motdepasse123!")
        self.tournament = Tournament.objects.create(
            venue=self.venue,
            organizer=self.organizer,
            title="Blitz",
            starts_at=timezone.now() + timedelta(days=3),
            max_players=2,
            ticket_price_cents=500,
            status=Tournament.Status.PUBLISHED,
        )
        self.checkout_url = f"/api/v1/tournaments/{self.tournament.slug}/checkout/"

    def start_checkout(self, user=None):
        self.client.force_authenticate(user or self.player)
        with mock.patch.object(
            gateway,
            "create_checkout_session",
            side_effect=lambda **kw: fake_session(kw["payment_id"]),
        ) as create:
            res = self.client.post(self.checkout_url)
        return res, create

    def post_event(self, event: dict, secret: str = SECRET):
        payload, header = signed(event, secret)
        return APIClient().post(
            WEBHOOK, payload, content_type="application/json", HTTP_STRIPE_SIGNATURE=header
        )

    def completed_event(self, payment: Payment, event_id="evt_1", **overrides):
        session = {
            "id": payment.stripe_checkout_session_id,
            "payment_status": "paid",
            "amount_total": payment.amount_cents,
            "currency": "eur",
            "payment_intent": "pi_123",
            "metadata": {"payment_id": str(payment.pk)},
        }
        session.update(overrides)
        return {"id": event_id, "type": "checkout.session.completed", "data": {"object": session}}


class CheckoutTests(PaymentsBase):
    def test_checkout_reserves_spot_and_freezes_split(self):
        res, create = self.start_checkout()
        self.assertEqual(res.status_code, 201, res.data)
        self.assertTrue(res.data["checkout_url"].startswith("https://checkout.stripe.com/"))
        create.assert_called_once()
        self.assertEqual(create.call_args.kwargs["amount_cents"], 500)

        payment = Payment.objects.get()
        self.assertEqual(payment.status, Payment.Status.PENDING)
        self.assertEqual((payment.venue_amount_cents, payment.platform_amount_cents), (350, 150))
        reg = Registration.objects.get()
        self.assertEqual(reg.status, Registration.Status.PENDING_PAYMENT)

    def test_double_click_reuses_open_checkout(self):
        first, _ = self.start_checkout()
        second, create = self.start_checkout()
        self.assertEqual(second.status_code, 200)
        self.assertEqual(second.data["checkout_url"], first.data["checkout_url"])
        create.assert_not_called()
        self.assertEqual(Payment.objects.count(), 1)

    def test_requires_authentication(self):
        res = APIClient().post(self.checkout_url)
        self.assertEqual(res.status_code, 401)

    def test_free_tournament_has_no_checkout(self):
        self.tournament.ticket_price_cents = 0
        self.tournament.save()
        res, create = self.start_checkout()
        self.assertEqual(res.status_code, 400)
        create.assert_not_called()

    def test_full_tournament_refused(self):
        others = [User.objects.create_user(f"o{i}@test.fr", "Motdepasse123!") for i in range(2)]
        for user in others:
            self.start_checkout(user)
        res, _ = self.start_checkout()
        self.assertEqual(res.status_code, 400)
        self.assertIn("complet", res.data["detail"])

    def test_stripe_down_releases_spot(self):
        self.client.force_authenticate(self.player)
        with mock.patch.object(
            gateway, "create_checkout_session", side_effect=gateway.PaymentGatewayError("down")
        ):
            res = self.client.post(self.checkout_url)
        self.assertEqual(res.status_code, 503)
        self.assertEqual(Payment.objects.get().status, Payment.Status.FAILED)
        self.assertEqual(Registration.objects.get().status, Registration.Status.CANCELLED)
        self.assertEqual(self.tournament.spots_left, 2)


class WebhookTests(PaymentsBase):
    def setUp(self):
        super().setUp()
        self.start_checkout()
        self.payment = Payment.objects.get()

    def test_rejects_bad_signature(self):
        res = self.post_event(self.completed_event(self.payment), secret="whsec_autre")
        self.assertEqual(res.status_code, 400)
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.Status.PENDING)

    def test_rejects_missing_signature(self):
        res = APIClient().post(WEBHOOK, b"{}", content_type="application/json")
        self.assertEqual(res.status_code, 400)

    @override_settings(STRIPE_WEBHOOK_SECRET="")
    def test_unconfigured_secret_is_an_error_not_a_bypass(self):
        res = self.post_event(self.completed_event(self.payment))
        self.assertEqual(res.status_code, 503)

    def test_completed_confirms_registration_and_queues_transfer(self):
        res = self.post_event(self.completed_event(self.payment))
        self.assertEqual(res.status_code, 200)
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.Status.PAID)
        self.assertEqual(Registration.objects.get().status, Registration.Status.CONFIRMED)
        transfer = Transfer.objects.get()
        self.assertEqual(transfer.recipient, self.owner)
        self.assertEqual(transfer.amount_cents, 350)
        # Le bar n'a pas encore fait son onboarding Stripe : le reversement attend
        self.assertEqual(transfer.status, Transfer.Status.AWAITING_ONBOARDING)

    def test_same_event_processed_once(self):
        event = self.completed_event(self.payment)
        self.post_event(event)
        res = self.post_event(event)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(StripeEvent.objects.count(), 1)
        self.assertEqual(Transfer.objects.count(), 1)

    def test_amount_mismatch_flags_for_review(self):
        self.post_event(self.completed_event(self.payment, amount_total=100))
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.Status.NEEDS_REVIEW)
        self.assertEqual(Registration.objects.get().status, Registration.Status.PENDING_PAYMENT)
        self.assertFalse(Transfer.objects.exists())

    def test_expired_session_releases_spot(self):
        event = self.completed_event(self.payment)
        event["type"] = "checkout.session.expired"
        self.post_event(event)
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.Status.EXPIRED)
        self.assertEqual(Registration.objects.get().status, Registration.Status.CANCELLED)

    def test_payment_after_unregister_is_flagged(self):
        self.client.post(f"/api/v1/tournaments/{self.tournament.slug}/unregister/")
        self.post_event(self.completed_event(self.payment))
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.Status.NEEDS_REVIEW)


class TransferTests(PaymentsBase):
    def setUp(self):
        super().setUp()
        self.start_checkout()
        self.payment = Payment.objects.get()
        self.owner.stripe_account_id = "acct_bar"
        self.owner.save()

    def pay(self):
        self.post_event(self.completed_event(self.payment))
        return Transfer.objects.get()

    def test_account_updated_releases_waiting_transfers(self):
        transfer = self.pay()
        self.assertEqual(transfer.status, Transfer.Status.AWAITING_ONBOARDING)
        account = {
            "id": "acct_bar",
            "payouts_enabled": True,
            "capabilities": {"transfers": "active"},
        }
        with (
            mock.patch.object(gateway, "get_charge_id", return_value="ch_1"),
            mock.patch.object(gateway, "create_transfer", return_value="tr_1") as create,
            self.captureOnCommitCallbacks(execute=True),
        ):
            self.post_event(
                {"id": "evt_acct", "type": "account.updated", "data": {"object": account}}
            )
        self.owner.refresh_from_db()
        self.assertTrue(self.owner.can_receive_payouts)
        transfer.refresh_from_db()
        self.assertEqual(transfer.status, Transfer.Status.SENT)
        self.assertEqual(create.call_args.kwargs["source_transaction"], "ch_1")
        self.assertEqual(create.call_args.kwargs["destination"], "acct_bar")

    def test_execute_transfer_is_idempotent(self):
        self.owner.stripe_payouts_enabled = True
        self.owner.save()
        with (
            mock.patch.object(gateway, "get_charge_id", return_value="ch_1"),
            mock.patch.object(gateway, "create_transfer", return_value="tr_1") as create,
            self.captureOnCommitCallbacks(execute=True),
        ):
            transfer = self.pay()
            execute_transfer(transfer.pk)
        create.assert_called_once()
        transfer.refresh_from_db()
        self.assertEqual(transfer.stripe_transfer_id, "tr_1")

    def test_failed_transfer_is_recorded(self):
        self.owner.stripe_payouts_enabled = True
        self.owner.save()
        with (
            mock.patch.object(gateway, "get_charge_id", return_value="ch_1"),
            mock.patch.object(
                gateway, "create_transfer", side_effect=gateway.PaymentGatewayError("refus")
            ),
            self.captureOnCommitCallbacks(execute=True),
        ):
            transfer = self.pay()
        transfer.refresh_from_db()
        self.assertEqual(transfer.status, Transfer.Status.FAILED)
        self.assertEqual(transfer.failure_message, "refus")


class ConnectAndHistoryTests(PaymentsBase):
    def test_player_cannot_onboard(self):
        self.client.force_authenticate(self.player)
        res = self.client.post("/api/v1/payments/connect/")
        self.assertEqual(res.status_code, 400)

    def test_venue_owner_onboarding_creates_account_once(self):
        self.client.force_authenticate(self.owner)
        with (
            mock.patch.object(gateway, "create_express_account", return_value="acct_1") as acc,
            mock.patch.object(
                gateway, "create_onboarding_link", return_value="https://connect.stripe.com/x"
            ),
        ):
            first = self.client.post("/api/v1/payments/connect/")
            second = self.client.post("/api/v1/payments/connect/")
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.data["onboarding_url"], "https://connect.stripe.com/x")
        acc.assert_called_once()
        status = self.client.get("/api/v1/payments/connect/").data
        self.assertEqual(status, {"has_account": True, "payouts_enabled": False})

    def test_history_shows_only_own_payments(self):
        self.start_checkout()
        other = User.objects.create_user("autre@test.fr", "Motdepasse123!")
        self.client.force_authenticate(other)
        self.assertEqual(self.client.get("/api/v1/payments/history/").data["count"], 0)
        self.client.force_authenticate(self.player)
        data = self.client.get("/api/v1/payments/history/").data
        self.assertEqual(data["count"], 1)
        self.assertEqual(data["results"][0]["tournament_slug"], self.tournament.slug)
