from datetime import UTC, datetime, timedelta
from unittest import mock

from django.utils import timezone
from rest_framework.test import APIClient

from apps.payments import gateway
from apps.payments.models import Payment, SaleType
from apps.payments.tests.test_checkout_webhook import PaymentsBase, fake_session
from apps.ticketing import subscriptions
from apps.ticketing.models import Subscription, SubscriptionPlan
from apps.ticketing.subscriptions import LOCAL_TZ, month_start
from apps.tournaments.models import Registration, Tournament

PLANS = "/api/v1/ticketing/plans/"
STATUS = "/api/v1/ticketing/subscription/"
RENEWAL = "/api/v1/ticketing/subscription/renewal/"


def ts(moment: datetime) -> int:
    return int(moment.timestamp())


class SubscriptionBase(PaymentsBase):
    def setUp(self):
        super().setUp()
        self.monthly = SubscriptionPlan.objects.get(months=1)
        self.quarterly = SubscriptionPlan.objects.get(months=3)
        self.next_month = month_start(timezone.now(), add_months=1)

    def subscribe(self, user=None, plan=None, stripe_id="sub_1", **extra):
        """Simule les webhooks Stripe d'un abonnement actif."""
        user = user or self.player
        plan = plan or self.monthly
        now = timezone.now()
        obj = {
            "id": stripe_id,
            "status": "active",
            "customer": "cus_1",
            "cancel_at_period_end": False,
            "metadata": {"user_id": str(user.pk), "plan_id": str(plan.pk)},
            "items": {
                "data": [
                    {
                        "current_period_start": ts(now),
                        "current_period_end": ts(month_start(now, add_months=plan.months)),
                    }
                ]
            },
        }
        obj.update(extra)
        self.post_event(
            {
                "id": f"evt_{stripe_id}_{obj['status']}",
                "type": "customer.subscription.updated",
                "data": {"object": obj},
            }
        )
        return Subscription.objects.get(stripe_subscription_id=stripe_id)

    def tournament_on(self, starts_at, title="Rapide"):
        return Tournament.objects.create(
            venue=self.venue,
            organizer=self.organizer,
            title=title,
            starts_at=starts_at,
            max_players=10,
            ticket_price_cents=500,
            status=Tournament.Status.PUBLISHED,
        )

    def use_subscription(self, tournament, user=None):
        self.client.force_authenticate(user or self.player)
        return self.client.post(
            f"/api/v1/tournaments/{tournament.slug}/register-with-subscription/"
        )


class CalendarTests(SubscriptionBase):
    def test_month_start_rolls_over_year(self):
        december = datetime(2026, 12, 15, 10, tzinfo=LOCAL_TZ)
        self.assertEqual(month_start(december, 1), datetime(2027, 1, 1, tzinfo=LOCAL_TZ))
        self.assertEqual(month_start(december, 3), datetime(2027, 3, 1, tzinfo=LOCAL_TZ))
        self.assertEqual(month_start(december), datetime(2026, 12, 1, tzinfo=LOCAL_TZ))


class SubscribeTests(SubscriptionBase):
    def test_plans_are_public(self):
        data = APIClient().get(PLANS).data
        self.assertEqual(
            [(p["months"], p["price_cents"], p["monthly_price_cents"]) for p in data],
            [(1, 1599, 1599), (3, 4197, 1399)],
        )

    def test_checkout_requires_authentication(self):
        res = APIClient().post(f"{PLANS}{self.monthly.pk}/checkout/")
        self.assertEqual(res.status_code, 401)

    def test_checkout_anchors_renewal_on_first_of_next_month(self):
        self.client.force_authenticate(self.player)
        with (
            mock.patch.object(gateway, "create_customer", return_value="cus_1") as customer,
            mock.patch.object(
                gateway, "create_subscription_checkout", return_value=fake_session(9)
            ) as checkout,
        ):
            res = self.client.post(f"{PLANS}{self.quarterly.pk}/checkout/")
            self.client.post(f"{PLANS}{self.quarterly.pk}/checkout/")
        self.assertEqual(res.status_code, 201, res.data)
        customer.assert_called_once()  # client Stripe créé une seule fois
        kwargs = checkout.call_args.kwargs
        self.assertEqual(kwargs["billing_cycle_anchor"], self.next_month)
        self.assertEqual((kwargs["amount_cents"], kwargs["interval_months"]), (4197, 3))
        self.player.refresh_from_db()
        self.assertEqual(self.player.stripe_customer_id, "cus_1")

    def test_cannot_subscribe_twice(self):
        self.subscribe()
        self.client.force_authenticate(self.player)
        res = self.client.post(f"{PLANS}{self.monthly.pk}/checkout/")
        self.assertEqual(res.status_code, 400)
        self.assertIn("déjà un abonnement", res.data["detail"])

    def test_subscription_webhook_activates(self):
        sub = self.subscribe()
        self.assertEqual(sub.status, Subscription.Status.ACTIVE)
        self.assertEqual(sub.user, self.player)
        self.assertEqual(sub.current_period_end, self.next_month)
        self.client.force_authenticate(self.player)
        data = self.client.get(STATUS).data
        self.assertEqual(data["subscription"]["plan"]["months"], 1)
        self.assertEqual(data["remaining_this_month"], 4)

    def test_invoice_paid_records_real_amount_once(self):
        now = timezone.now()
        invoice = {
            "id": "in_1",
            "customer": "cus_1",
            "amount_paid": 823,  # prorata du premier mois
            "parent": {
                "subscription_details": {
                    "subscription": "sub_new",
                    "metadata": {"user_id": str(self.player.pk), "plan_id": str(self.monthly.pk)},
                }
            },
            "lines": {"data": [{"period": {"start": ts(now), "end": ts(self.next_month)}}]},
        }
        self.post_event({"id": "evt_inv", "type": "invoice.paid", "data": {"object": invoice}})
        self.post_event({"id": "evt_inv_bis", "type": "invoice.paid", "data": {"object": invoice}})
        payment = Payment.objects.get(stripe_invoice_id="in_1")
        self.assertEqual(payment.sale_type, SaleType.SUBSCRIPTION)
        self.assertEqual((payment.amount_cents, payment.platform_amount_cents), (823, 823))
        self.assertEqual(payment.status, Payment.Status.PAID)
        sub = Subscription.objects.get(stripe_subscription_id="sub_new")
        self.assertEqual(sub.status, Subscription.Status.ACTIVE)
        self.assertEqual(payment.subscription, sub)

    def test_deleted_subscription_ends_access(self):
        self.subscribe()
        self.subscribe(status="canceled")
        self.assertIsNone(subscriptions.current_subscription(self.player))


class QuotaTests(SubscriptionBase):
    def test_four_tournaments_per_month(self):
        self.subscribe()
        day = self.next_month + timedelta(days=2)
        tournaments = [self.tournament_on(day + timedelta(hours=i), f"T{i}") for i in range(5)]
        for t in tournaments[:4]:
            self.assertEqual(self.use_subscription(t).status_code, 201)
        res = self.use_subscription(tournaments[4])
        self.assertEqual(res.status_code, 400)
        self.assertIn("4 tournois", res.data["detail"])
        reg = Registration.objects.filter(payment_method=Registration.PaymentMethod.SUBSCRIPTION)
        self.assertEqual(reg.count(), 4)

    def test_quota_is_per_calendar_month(self):
        self.subscribe()
        first = self.next_month + timedelta(days=1)
        for i in range(4):
            self.use_subscription(self.tournament_on(first + timedelta(hours=i), f"A{i}"))
        later = month_start(timezone.now(), add_months=2) + timedelta(days=1)
        self.assertEqual(self.use_subscription(self.tournament_on(later, "B")).status_code, 201)

    def test_unregister_frees_quota(self):
        self.subscribe()
        day = self.next_month + timedelta(days=3)
        tournaments = [self.tournament_on(day + timedelta(hours=i), f"T{i}") for i in range(5)]
        for t in tournaments[:4]:
            self.use_subscription(t)
        self.client.post(f"/api/v1/tournaments/{tournaments[0].slug}/unregister/")
        self.assertEqual(self.use_subscription(tournaments[4]).status_code, 201)

    def test_without_subscription_refused(self):
        res = self.use_subscription(self.tournament)
        self.assertEqual(res.status_code, 400)
        self.assertFalse(Registration.objects.exists())

    def test_past_due_refused(self):
        self.subscribe()
        self.subscribe(status="past_due")
        self.assertEqual(self.use_subscription(self.tournament).status_code, 400)

    def test_tournament_after_cancelled_period_refused(self):
        self.subscribe(cancel_at_period_end=True)
        after = month_start(timezone.now(), add_months=2) + timedelta(days=1)
        res = self.use_subscription(self.tournament_on(after))
        self.assertEqual(res.status_code, 400)
        self.assertIn("après la fin", res.data["detail"])

    def test_free_tournament_not_counted(self):
        self.subscribe()
        self.tournament.ticket_price_cents = 0
        self.tournament.save()
        self.assertEqual(self.use_subscription(self.tournament).status_code, 400)


class RenewalAndGiftTests(SubscriptionBase):
    def test_cancel_at_period_end(self):
        self.subscribe()
        self.client.force_authenticate(self.player)
        with mock.patch.object(gateway, "set_cancel_at_period_end") as cancel:
            res = self.client.post(RENEWAL, {"renew": False}, format="json")
        self.assertEqual(res.status_code, 200)
        cancel.assert_called_once_with("sub_1", True)
        self.assertTrue(res.data["cancel_at_period_end"])

    def test_renewal_without_subscription(self):
        self.client.force_authenticate(self.player)
        res = self.client.post(RENEWAL, {"renew": False}, format="json")
        self.assertEqual(res.status_code, 400)

    def test_admin_gift_and_expiry(self):
        from apps.accounts.models import User

        admin_user = User.objects.create_superuser("admin@test.fr", "Motdepasse123!")
        self.client.force_login(admin_user)
        res = self.client.post(
            "/admin/ticketing/subscription/add/",
            {"user": self.player.pk, "plan": self.monthly.pk, "months": 2, "note": "concours"},
        )
        self.assertEqual(res.status_code, 302)
        gift = Subscription.objects.get(is_gift=True)
        self.assertEqual(gift.current_period_end, month_start(timezone.now(), add_months=2))
        self.assertEqual(subscriptions.current_subscription(self.player), gift)

        # Un cadeau ne se renouvelle pas
        self.client.force_authenticate(self.player)
        self.assertEqual(self.client.post(RENEWAL, {"renew": True}, format="json").status_code, 400)

        gift.current_period_end = datetime.now(tz=UTC) - timedelta(minutes=1)
        gift.save()
        self.assertEqual(subscriptions.expire_gift_subscriptions(), 1)
        gift.refresh_from_db()
        self.assertEqual(gift.status, Subscription.Status.CANCELED)
