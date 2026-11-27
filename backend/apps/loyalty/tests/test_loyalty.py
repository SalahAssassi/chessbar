from datetime import timedelta
from unittest import mock

from django.core.cache import cache
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.loyalty import services
from apps.loyalty.models import Badge, LoyaltySettings, Referral, UserBadge
from apps.payments import gateway
from apps.payments.models import SaleType
from apps.payments.services import record_paid_invoice
from apps.ratings.models import PlayerRating
from apps.ratings.services import season_for
from apps.ratings.tests.test_ratings import RatingFlowBase
from apps.ticketing.models import SubscriptionPlan, TicketPack
from apps.tournaments.models import Game, Registration, Tournament

REGISTER = "/api/v1/accounts/register/"


def signup(email, code=""):
    return APIClient().post(
        REGISTER,
        {
            "email": email,
            "password": "Echiquier-2026!",
            "first_name": "Filleul",
            "last_name": "Test",
            "accept_terms": True,
            "referral_code": code,
        },
        format="json",
    )


class ReferralTests(RatingFlowBase):
    def setUp(self):
        super().setUp()
        cache.clear()
        self.sponsor = self.players[0]
        self.code = services.code_for(self.sponsor).code

    def pay_subscription(self, user, invoice="in_1"):
        plan = SubscriptionPlan.objects.get(months=1)
        with self.captureOnCommitCallbacks(execute=True):
            record_paid_invoice(
                user,
                sale_type=SaleType.SUBSCRIPTION,
                amount_cents=plan.price_cents,
                invoice_id=invoice,
            )

    def test_code_is_stable_and_readable(self):
        self.assertEqual(services.code_for(self.sponsor).code, self.code)
        self.assertEqual(len(self.code), 8)
        self.assertFalse(set(self.code) & set("0O1I"))
        self.assertTrue(services.referral_link(self.sponsor).endswith(f"parrain={self.code}"))

    def test_signup_with_code_links_referral(self):
        res = signup("filleul@test.fr", self.code.lower())
        self.assertEqual(res.status_code, 201, res.data)
        referral = Referral.objects.get()
        self.assertEqual((referral.referrer, referral.status), (self.sponsor, "pending"))

    def test_unknown_code_rejects_signup(self):
        res = signup("filleul@test.fr", "XXXXXXXX")
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.data["detail"], "Code de parrainage inconnu.")
        self.assertFalse(User.objects.filter(email="filleul@test.fr").exists())

    def test_first_subscription_rewards_sponsor_once(self):
        signup("filleul@test.fr", self.code)
        referee = User.objects.get(email="filleul@test.fr")
        with (
            mock.patch.object(gateway, "create_customer", return_value="cus_sponsor"),
            mock.patch.object(gateway, "credit_customer_balance", return_value="cbtxn_1") as credit,
        ):
            self.pay_subscription(referee, "in_1")
            self.pay_subscription(referee, "in_2")  # renouvellement : pas de 2e réduction
        credit.assert_called_once()
        self.assertEqual(credit.call_args.kwargs["amount_cents"], 500)
        self.assertEqual(credit.call_args.kwargs["customer_id"], "cus_sponsor")
        referral = Referral.objects.get()
        self.assertEqual(referral.status, Referral.Status.REWARDED)
        self.assertEqual(referral.stripe_balance_transaction_id, "cbtxn_1")

        self.client.force_authenticate(self.sponsor)
        summary = self.client.get("/api/v1/loyalty/referral/").data
        self.assertEqual((summary["referrals"], summary["rewarded"]), (1, 1))
        self.assertEqual(summary["total_reward_cents"], 500)

    def test_pack_purchase_does_not_reward(self):
        signup("filleul@test.fr", self.code)
        referee = User.objects.get(email="filleul@test.fr")
        pack = TicketPack.objects.first()
        with mock.patch.object(gateway, "credit_customer_balance") as credit:
            record_paid_invoice(
                referee,
                sale_type=SaleType.TICKET_PACK,
                amount_cents=pack.price_cents,
                invoice_id="in_pack",
                ticket_pack=pack,
            )
        credit.assert_not_called()
        self.assertEqual(Referral.objects.get().status, Referral.Status.PENDING)

    def test_stripe_failure_then_admin_retry(self):
        signup("filleul@test.fr", self.code)
        referee = User.objects.get(email="filleul@test.fr")
        self.sponsor.stripe_customer_id = "cus_sponsor"
        self.sponsor.save()
        with mock.patch.object(
            gateway, "credit_customer_balance", side_effect=gateway.PaymentGatewayError("down")
        ):
            self.pay_subscription(referee)
        referral = Referral.objects.get()
        self.assertEqual(referral.status, Referral.Status.FAILED)

        admin_user = User.objects.create_superuser("admin@test.fr", "x")
        self.client.force_login(admin_user)
        with mock.patch.object(gateway, "credit_customer_balance", return_value="cbtxn_2"):
            self.client.post(
                "/admin/loyalty/referral/", {"action": "retry", "_selected_action": [referral.pk]}
            )
        referral.refresh_from_db()
        self.assertEqual(referral.status, Referral.Status.REWARDED)

    def test_zero_reward_needs_no_stripe(self):
        settings = LoyaltySettings.current()
        settings.referral_reward_cents = 0
        settings.save()
        signup("filleul@test.fr", self.code)
        with mock.patch.object(gateway, "credit_customer_balance") as credit:
            self.pay_subscription(User.objects.get(email="filleul@test.fr"))
        credit.assert_not_called()
        self.assertEqual(Referral.objects.get().status, Referral.Status.REWARDED)

    def test_cannot_refer_yourself(self):
        with self.assertRaises(services.LoyaltyError):
            services.attach_referral(self.sponsor, self.code)


class BadgeTests(RatingFlowBase):
    def finished_tournament(self, player, i):
        t = Tournament.objects.create(
            venue=self.paris,
            organizer=self.organizer,
            title=f"T{i}",
            starts_at=timezone.now() - timedelta(days=i + 1),
            ticket_price_cents=0,
            status=Tournament.Status.FINISHED,
        )
        Registration.objects.create(
            tournament=t, player=player, status=Registration.Status.CONFIRMED
        )

    def codes(self, user):
        return set(UserBadge.objects.filter(user=user).values_list("badge__code", flat=True))

    def test_catalog_lists_all_badges(self):
        data = APIClient().get("/api/v1/loyalty/badges/").data
        self.assertEqual(len(data), Badge.objects.count())
        self.assertEqual(data[0]["code"], "tournaments-5")

    def test_tournament_count_badges_awarded_once(self):
        player = self.players[0]
        for i in range(4):
            self.finished_tournament(player, i)
        services.evaluate_player(player)
        self.assertEqual(self.codes(player), set())
        self.finished_tournament(player, 4)
        services.evaluate_player(player)
        services.evaluate_player(player)
        self.assertEqual(self.codes(player), {"tournaments-5"})

    def test_finishing_a_tournament_triggers_evaluation(self):
        player = self.players[0]
        for i in range(4):
            self.finished_tournament(player, i)
        t = self.play(self.players[:2])
        self.result(Game.objects.get(round__tournament=t), "1-0")  # dernière partie → fin
        t.refresh_from_db()
        self.assertEqual(t.status, Tournament.Status.FINISHED)
        self.assertIn("tournaments-5", self.codes(player))

    def test_elo_gain_badge(self):
        player = self.players[1]
        PlayerRating.objects.create(user=player, rating=1290, peak_rating=1300, games_played=9)
        services.evaluate_player(player)
        self.assertIn("elo-plus-100", self.codes(player))

    def test_bar_champions_per_season(self):
        t = self.play(self.players[:2])
        game = Game.objects.get(round__tournament=t)
        self.result(game, "1-0")
        season = season_for(timezone.localdate(t.starts_at))
        self.assertEqual(services.crown_bar_champions(season), 1)
        self.assertEqual(services.crown_bar_champions(season), 0)  # pas de doublon
        award = UserBadge.objects.get(badge__code="bar-champion")
        self.assertEqual((award.user, award.venue, award.season), (game.white, self.paris, season))

        res = APIClient().get(f"/api/v1/loyalty/players/{game.white.public_id}/badges/")
        self.assertEqual(res.data[0]["venue"], "Le Fou")

    def test_player_card(self):
        self.assertEqual(APIClient().get("/api/v1/loyalty/card/").status_code, 401)
        self.client.force_authenticate(self.players[0])
        data = self.client.get("/api/v1/loyalty/card/").data
        self.assertTrue(data["profile_url"].endswith(f"/joueurs/{self.players[0].public_id}"))
        self.assertEqual(data["rating"], 1200)
        self.assertNotIn("@", str(data))
