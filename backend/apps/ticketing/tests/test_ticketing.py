from unittest import mock

from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.payments import gateway
from apps.payments.models import Payment, SaleType
from apps.payments.tests.test_checkout_webhook import PaymentsBase, fake_session
from apps.ticketing import services
from apps.ticketing.models import TicketMovement, TicketPack, TicketWallet
from apps.tournaments.models import Registration

PACKS = "/api/v1/ticketing/packs/"
WALLET = "/api/v1/ticketing/wallet/"


class TicketingBase(PaymentsBase):
    def setUp(self):
        super().setUp()
        self.pack10 = TicketPack.objects.get(tickets=10)
        self.pack20 = TicketPack.objects.get(tickets=20)

    def buy_pack(self, pack, event_id):
        self.client.force_authenticate(self.player)
        with mock.patch.object(
            gateway,
            "create_checkout_session",
            side_effect=lambda **kw: fake_session(kw["payment_id"]),
        ):
            res = self.client.post(f"{PACKS}{pack.pk}/checkout/")
        payment = Payment.objects.get(pk=res.data["payment_id"])
        self.post_event(self.completed_event(payment, event_id=event_id))
        payment.refresh_from_db()
        return payment

    def wallet(self, user=None):
        return TicketWallet.objects.get(user=user or self.player)

    def give(self, count, user=None):
        services.grant_tickets(user or self.player, count, "test")

    def use_ticket(self, user=None, tournament=None):
        self.client.force_authenticate(user or self.player)
        slug = (tournament or self.tournament).slug
        return self.client.post(f"/api/v1/tournaments/{slug}/register-with-ticket/")


class PackTests(TicketingBase):
    def test_default_packs_are_public(self):
        res = APIClient().get(PACKS)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(
            [(p["tickets"], p["price_cents"], p["unit_price_cents"]) for p in res.data],
            [(10, 4500, 450), (20, 7000, 350)],
        )

    def test_checkout_requires_authentication(self):
        res = APIClient().post(f"{PACKS}{self.pack10.pk}/checkout/")
        self.assertEqual(res.status_code, 401)

    def test_inactive_pack_cannot_be_bought(self):
        self.pack10.is_active = False
        self.pack10.save()
        self.client.force_authenticate(self.player)
        res = self.client.post(f"{PACKS}{self.pack10.pk}/checkout/")
        self.assertEqual(res.status_code, 404)

    def test_paid_pack_credits_tickets_and_loyalty_bonus(self):
        payment = self.buy_pack(self.pack10, "evt_pack")
        self.assertEqual(payment.status, Payment.Status.PAID)
        self.assertEqual(payment.sale_type, SaleType.TICKET_PACK)
        self.assertEqual((payment.amount_cents, payment.platform_amount_cents), (4500, 4500))
        wallet = self.wallet()
        self.assertEqual((wallet.balance, wallet.purchased_total), (11, 10))  # 11e offert
        self.assertEqual(
            set(wallet.movements.values_list("reason", "delta")),
            {(TicketMovement.Reason.PURCHASE, 10), (TicketMovement.Reason.LOYALTY_BONUS, 1)},
        )

    def test_pack20_gives_two_bonus_tickets(self):
        self.buy_pack(self.pack20, "evt_pack20")
        self.assertEqual(self.wallet().balance, 22)

    def test_pack_credited_once_even_if_event_replayed(self):
        payment = self.buy_pack(self.pack10, "evt_pack")
        self.post_event(self.completed_event(payment, event_id="evt_pack"))
        self.assertEqual(self.wallet().balance, 11)

    def test_unit_tickets_count_towards_loyalty(self):
        wallet, _ = TicketWallet.objects.get_or_create(user=self.player)
        wallet.purchased_total = 9
        wallet.save()
        self.start_checkout()
        payment = Payment.objects.get(sale_type=SaleType.TOURNAMENT_TICKET)
        self.post_event(self.completed_event(payment))
        wallet.refresh_from_db()
        self.assertEqual((wallet.purchased_total, wallet.balance), (10, 1))

    def test_wallet_endpoint(self):
        self.assertEqual(APIClient().get(WALLET).status_code, 401)
        self.give(3)
        self.client.force_authenticate(self.player)
        data = self.client.get(WALLET).data
        self.assertEqual(data["balance"], 3)
        self.assertEqual(data["tickets_until_free"], 10)
        self.assertEqual(data["movements"][0]["reason"], TicketMovement.Reason.ADMIN_GRANT)


class UseTicketTests(TicketingBase):
    def test_no_ticket_refused(self):
        res = self.use_ticket()
        self.assertEqual(res.status_code, 400)
        self.assertIn("plus de ticket", res.data["detail"])
        self.assertFalse(Registration.objects.exists())

    def test_ticket_confirms_registration(self):
        self.give(2)
        res = self.use_ticket()
        self.assertEqual(res.status_code, 201, res.data)
        reg = Registration.objects.get()
        self.assertEqual(reg.status, Registration.Status.CONFIRMED)
        self.assertEqual(reg.payment_method, Registration.PaymentMethod.TICKET)
        self.assertEqual(self.wallet().balance, 1)

    def test_duplicate_does_not_consume_ticket(self):
        self.give(2)
        self.use_ticket()
        res = self.use_ticket()
        self.assertEqual(res.status_code, 400)
        self.assertEqual(self.wallet().balance, 1)

    def test_full_tournament_does_not_consume_ticket(self):
        for i in range(2):
            user = User.objects.create_user(f"plein{i}@test.fr", "Motdepasse123!")
            self.give(1, user)
            self.use_ticket(user)
        self.give(1)
        res = self.use_ticket()
        self.assertEqual(res.status_code, 400)
        self.assertEqual(self.wallet().balance, 1)

    def test_free_tournament_does_not_take_ticket(self):
        self.tournament.ticket_price_cents = 0
        self.tournament.save()
        self.give(1)
        res = self.use_ticket()
        self.assertEqual(res.status_code, 400)
        self.assertEqual(self.wallet().balance, 1)

    def test_unregister_gives_ticket_back(self):
        self.give(1)
        self.use_ticket()
        res = self.client.post(f"/api/v1/tournaments/{self.tournament.slug}/unregister/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(self.wallet().balance, 1)
        self.assertTrue(
            self.wallet().movements.filter(reason=TicketMovement.Reason.REFUND).exists()
        )

    def test_unregister_after_card_payment_flags_refund(self):
        self.start_checkout()
        payment = Payment.objects.get()
        self.post_event(self.completed_event(payment))
        self.client.post(f"/api/v1/tournaments/{self.tournament.slug}/unregister/")
        payment.refresh_from_db()
        self.assertEqual(payment.status, Payment.Status.NEEDS_REVIEW)
        self.assertIn("remboursement", payment.review_reason)

    def test_grant_rejects_non_positive(self):
        with self.assertRaises(services.TicketError):
            services.grant_tickets(self.player, 0)


class AdminGrantTests(TicketingBase):
    def test_admin_action_grants_tickets(self):
        admin_user = User.objects.create_superuser("admin@test.fr", "Motdepasse123!")
        wallet, _ = TicketWallet.objects.get_or_create(user=self.player)
        self.client.force_login(admin_user)
        url = "/admin/ticketing/ticketwallet/"
        form = self.client.post(url, {"action": "grant", "_selected_action": [wallet.pk]})
        self.assertEqual(form.status_code, 200)
        self.assertContains(form, "Tickets à offrir")
        res = self.client.post(
            url,
            {"action": "grant", "_selected_action": [wallet.pk], "apply": "1", "count": 4},
        )
        self.assertEqual(res.status_code, 302)
        wallet.refresh_from_db()
        self.assertEqual(wallet.balance, 4)
