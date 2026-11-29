"""Part du bar quand un abonné joue chez lui (45 % de prix mensuel ÷ tournois inclus)."""

from unittest import mock

from apps.accounts.models import User
from apps.payments import gateway
from apps.payments.models import SaleType, Transfer
from apps.payments.services import record_paid_invoice
from apps.ticketing import services, subscriptions
from apps.ticketing.tests.test_subscriptions import SubscriptionBase
from apps.tournaments.models import Game
from apps.tournaments.services import record_result, start_tournament


class SubscriptionVenueShareTests(SubscriptionBase):
    def setUp(self):
        super().setUp()
        self.tournament.max_players = 4
        self.tournament.save()
        self.opponent = User.objects.create_user("adversaire@test.fr", "x")
        services.grant_tickets(self.opponent, 1, "test")  # ticket offert : rien pour le bar

    def subscribed(self, plan, amount_cents, invoice="in_1"):
        subscription = self.subscribe(plan=plan)
        return record_paid_invoice(
            self.player,
            sale_type=SaleType.SUBSCRIPTION,
            amount_cents=amount_cents,
            invoice_id=invoice,
            subscription=subscription,
        )

    def finish(self):
        self.assertEqual(self.use_subscription(self.tournament).status_code, 201)
        services.register_with_ticket(self.tournament, self.opponent)
        start_tournament(self.tournament)
        with (
            mock.patch.object(gateway, "get_charge_id", return_value="ch_sub"),
            mock.patch.object(gateway, "create_transfer", return_value="tr_sub"),
            self.captureOnCommitCallbacks(execute=True),
        ):
            record_result(Game.objects.get(round__tournament=self.tournament), "1-0")

    def test_monthly_plan_gives_45_percent_of_3_99(self):
        payment = self.subscribed(self.monthly, 1599)
        self.finish()
        transfer = Transfer.objects.get()
        self.assertEqual(transfer.amount_cents, 179)  # 45 % de 15,99 € ÷ 4, arrondi inférieur
        self.assertEqual(transfer.payment, payment)
        self.assertEqual(transfer.registration.player, self.player)
        self.assertEqual(transfer.recipient, self.owner)

    def test_quarterly_plan_value_is_3_49(self):
        self.subscribed(self.quarterly, 4197)
        self.finish()
        self.assertEqual(Transfer.objects.get().amount_cents, 157)

    def test_share_never_exceeds_bar_part_of_a_small_prorated_invoice(self):
        self.subscribed(self.monthly, 100)  # 1er paiement au prorata : 1,00 €
        self.finish()
        self.assertEqual(Transfer.objects.get().amount_cents, 45)

    def test_gift_subscription_pays_nothing(self):
        subscriptions.gift_subscription(self.player, self.monthly, 2, "cadeau")
        self.finish()
        self.assertFalse(Transfer.objects.exists())

    def test_paid_once_per_registration(self):
        self.subscribed(self.monthly, 1599)
        self.finish()
        self.assertEqual(services.pay_venue_for_subscription_entries(self.tournament), 0)
        self.assertEqual(Transfer.objects.count(), 1)
