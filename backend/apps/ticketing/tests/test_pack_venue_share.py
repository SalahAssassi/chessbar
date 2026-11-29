"""Part du bar sur les tickets de pack utilisés (DECISIONS D8 : 45 % bar / 55 % plateforme)."""

from datetime import date
from unittest import mock

from django.core.exceptions import ValidationError

from apps.accounts.models import User
from apps.payments import gateway
from apps.payments.models import RevenueSplitRule, SaleType, Transfer
from apps.ticketing import services
from apps.ticketing.models import TicketLot
from apps.ticketing.tests.test_ticketing import TicketingBase
from apps.tournaments.models import Game, Registration
from apps.tournaments.services import cancel_registration, record_result, start_tournament
from apps.venues import billing


class PackVenueShareTests(TicketingBase):
    def setUp(self):
        super().setUp()
        self.opponent = User.objects.create_user("adversaire@test.fr", "x")
        services.grant_tickets(self.opponent, 1, "test")  # ticket offert : valeur nulle

    def onboard_bar(self):
        self.owner.stripe_account_id = "acct_bar"
        self.owner.stripe_payouts_enabled = True
        self.owner.save()

    def play_tournament(self):
        """Les deux joueurs entrent avec un ticket, puis le tournoi se termine."""
        services.register_with_ticket(self.tournament, self.player)
        services.register_with_ticket(self.tournament, self.opponent)
        start_tournament(self.tournament)
        game = Game.objects.get(round__tournament=self.tournament)
        with (
            mock.patch.object(gateway, "get_charge_id", return_value="ch_pack"),
            mock.patch.object(gateway, "create_transfer", return_value="tr_bar") as create,
            self.captureOnCommitCallbacks(execute=True),
        ):
            record_result(game, Game.Result.DRAW)
        return create

    def test_bar_gets_45_percent_of_a_pack10_ticket_when_tournament_ends(self):
        self.onboard_bar()
        payment = self.buy_pack(self.pack10, "evt_pack10")
        create = self.play_tournament()

        transfer = Transfer.objects.get()  # rien pour le ticket offert à l'adversaire
        self.assertEqual(transfer.amount_cents, 202)  # 45 % de 4,50 €, arrondi au centime inf.
        self.assertEqual(transfer.payment, payment)
        self.assertEqual(transfer.registration.player, self.player)
        self.assertEqual(transfer.status, Transfer.Status.SENT)
        create.assert_called_once()
        self.assertEqual(create.call_args.kwargs["source_transaction"], "ch_pack")

    def test_pack20_ticket_value_is_3_50(self):
        self.onboard_bar()
        self.buy_pack(self.pack20, "evt_pack20")
        self.play_tournament()
        self.assertEqual(Transfer.objects.get().amount_cents, 157)  # 45 % de 3,50 €

    def test_percentage_is_set_by_admin(self):
        rule = RevenueSplitRule.objects.get(sale_type=SaleType.PACK_TICKET_USE)
        rule.venue_percent, rule.platform_percent = 50, 50
        rule.save()
        self.buy_pack(self.pack10, "evt_pack10")
        self.play_tournament()
        self.assertEqual(Transfer.objects.get().amount_cents, 225)

    def test_rule_rejects_a_coach_share(self):
        rule = RevenueSplitRule.objects.get(sale_type=SaleType.PACK_TICKET_USE)
        rule.coach_percent, rule.platform_percent = 10, 45
        with self.assertRaises(ValidationError):
            rule.save()

    def test_bar_without_stripe_account_waits(self):
        self.buy_pack(self.pack10, "evt_pack10")
        create = self.play_tournament()
        self.assertEqual(Transfer.objects.get().status, Transfer.Status.AWAITING_ONBOARDING)
        create.assert_not_called()

    def test_nothing_paid_before_the_end_and_once_only(self):
        self.buy_pack(self.pack10, "evt_pack10")
        services.register_with_ticket(self.tournament, self.player)
        self.assertFalse(Transfer.objects.exists())
        self.play_tournament_after_registration()
        self.assertEqual(services.pay_venue_for_ticket_entries(self.tournament), 0)
        self.assertEqual(Transfer.objects.count(), 1)

    def play_tournament_after_registration(self):
        services.register_with_ticket(self.tournament, self.opponent)
        start_tournament(self.tournament)
        record_result(Game.objects.get(round__tournament=self.tournament), Game.Result.DRAW)

    def test_unregister_returns_ticket_to_its_lot_and_pays_nothing(self):
        self.buy_pack(self.pack10, "evt_pack10")
        services.register_with_ticket(self.tournament, self.player)
        paid_lot = TicketLot.objects.get(payment__isnull=False, quantity=10)
        self.assertEqual(paid_lot.remaining, 9)  # le plus ancien lot est utilisé d'abord
        cancel_registration(self.tournament, self.player)
        paid_lot.refresh_from_db()
        self.assertEqual(paid_lot.remaining, 10)
        self.assertEqual(self.wallet().balance, 11)
        self.assertFalse(Transfer.objects.exists())

    def test_free_loyalty_ticket_pays_nothing(self):
        services.grant_tickets(self.player, 1, "geste commercial")
        self.play_tournament()
        self.assertFalse(Transfer.objects.exists())
        self.assertEqual(
            Registration.objects.filter(payment_method=Registration.PaymentMethod.TICKET).count(),
            2,
        )

    def test_venue_report_includes_pack_share(self):
        self.buy_pack(self.pack10, "evt_pack10")
        self.play_tournament()
        month = self.tournament.starts_at.date().replace(day=1)
        report = billing.venue_report(self.venue, date(month.year, month.month, 1))
        self.assertEqual(report["ticket_revenue_cents"], 202)
