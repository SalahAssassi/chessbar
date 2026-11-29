"""Annulation d'un tournoi : chaque inscrit retrouve sa place (ticket, abonnement, carte)."""

from unittest import mock

from apps.accounts.models import User
from apps.notifications.models import Notification
from apps.payments import gateway
from apps.payments.models import Payment
from apps.payments.tests.test_checkout_webhook import PaymentsBase
from apps.ticketing import services as tickets
from apps.ticketing.models import TicketWallet
from apps.tournaments.models import Game, Registration, Tournament
from apps.tournaments.services import (
    TournamentError,
    cancel_tournament,
    record_result,
    start_tournament,
)


class CancellationTests(PaymentsBase):
    def setUp(self):
        super().setUp()
        self.ticket_player = User.objects.create_user("ticket@test.fr", "x")
        tickets.grant_tickets(self.ticket_player, 1, "test")
        tickets.register_with_ticket(self.tournament, self.ticket_player)

    def card_payment(self):
        self.start_checkout()
        payment = Payment.objects.get()
        with mock.patch.object(gateway, "get_charge_id", return_value="ch_1"):
            self.post_event(self.completed_event(payment))
        return payment

    def test_cancel_returns_tickets_flags_card_payments_and_notifies(self):
        payment = self.card_payment()
        cancel_tournament(self.tournament)

        self.tournament.refresh_from_db()
        self.assertEqual(self.tournament.status, Tournament.Status.CANCELLED)
        self.assertFalse(
            self.tournament.registrations.exclude(status=Registration.Status.CANCELLED).exists()
        )
        self.assertEqual(TicketWallet.objects.get(user=self.ticket_player).balance, 1)
        payment.refresh_from_db()
        self.assertEqual(payment.status, Payment.Status.NEEDS_REVIEW)
        self.assertIn("Tournoi annulé", payment.review_reason)
        sent = Notification.objects.filter(kind=Notification.Kind.TOURNAMENT_CANCELLED)
        self.assertEqual(sent.count(), 2)
        self.assertIn("ticket a été rendu", sent.get(user=self.ticket_player).body)

    def test_cancel_twice_changes_nothing(self):
        cancel_tournament(self.tournament)
        cancel_tournament(self.tournament)
        self.assertEqual(TicketWallet.objects.get(user=self.ticket_player).balance, 1)

    def test_finished_tournament_cannot_be_cancelled(self):
        self.tournament.ticket_price_cents = 0
        self.tournament.save()
        other = User.objects.create_user("autre@test.fr", "x")
        Registration.objects.create(
            tournament=self.tournament, player=other, status=Registration.Status.CONFIRMED
        )
        start_tournament(self.tournament)
        record_result(Game.objects.get(round__tournament=self.tournament), Game.Result.DRAW)
        with self.assertRaisesMessage(TournamentError, "terminé"):
            cancel_tournament(self.tournament)

    def test_api_delete_cancels_for_organizer_only(self):
        url = f"/api/v1/tournaments/{self.tournament.slug}/"
        self.client.force_authenticate(self.player)
        self.assertEqual(self.client.delete(url).status_code, 403)
        self.client.force_authenticate(self.organizer)
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertEqual(TicketWallet.objects.get(user=self.ticket_player).balance, 1)

    def test_bar_rejection_also_returns_places(self):
        self.client.force_authenticate(self.owner)
        res = self.client.post(f"/api/v1/tournaments/{self.tournament.slug}/reject/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(TicketWallet.objects.get(user=self.ticket_player).balance, 1)
