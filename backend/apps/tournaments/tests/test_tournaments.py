from datetime import timedelta

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.tournaments.models import Game, Registration, Tournament
from apps.tournaments.services import TournamentError, register_player, start_tournament
from apps.venues.models import Venue


class TournamentFlowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.owner = User.objects.create_user(
            "bar@test.fr", "Motdepasse123!", role=User.Role.VENUE_OWNER
        )
        self.venue = Venue.objects.create(
            owner=self.owner,
            name="Le Fou du Roi",
            address="x",
            city="Paris",
            postal_code="75011",
            status=Venue.Status.ACTIVE,
        )
        self.organizer = User.objects.create_user(
            "orga@test.fr", "Motdepasse123!", role=User.Role.ORGANIZER
        )
        self.players = [
            User.objects.create_user(f"j{i}@test.fr", "Motdepasse123!") for i in range(4)
        ]

    def make_tournament(self, **kw):
        data = {
            "venue": self.venue,
            "organizer": self.organizer,
            "title": "Blitz du mardi",
            "starts_at": timezone.now() + timedelta(days=2),
            "max_players": 4,
            "ticket_price_cents": 0,
            "status": Tournament.Status.PUBLISHED,
        }
        data.update(kw)
        return Tournament.objects.create(**data)

    # --- inscriptions ---------------------------------------------------------
    def test_free_tournament_confirms_directly(self):
        t = self.make_tournament()
        self.assertEqual(register_player(t, self.players[0]).status, Registration.Status.CONFIRMED)

    def test_paid_tournament_waits_for_payment(self):
        t = self.make_tournament(ticket_price_cents=500)
        self.assertEqual(
            register_player(
                t, self.players[0], payment_method=Registration.PaymentMethod.CARD
            ).status,
            Registration.Status.PENDING_PAYMENT,
        )

    def test_paid_tournament_cannot_be_joined_without_payment(self):
        t = self.make_tournament(ticket_price_cents=500)
        with self.assertRaises(TournamentError):
            register_player(t, self.players[0])
        self.client.force_authenticate(self.players[1])
        res = self.client.post(f"/api/v1/tournaments/{t.slug}/register/")
        self.assertEqual(res.status_code, 400)
        self.assertFalse(t.registrations.exists())

    def test_full_and_duplicate(self):
        t = self.make_tournament(max_players=1)
        register_player(t, self.players[0])
        with self.assertRaises(TournamentError):
            register_player(t, self.players[0])
        with self.assertRaises(TournamentError):
            register_player(t, self.players[1])

    def test_draft_hidden_from_public(self):
        self.make_tournament(status=Tournament.Status.DRAFT)
        self.assertEqual(self.client.get("/api/v1/tournaments/").json()["count"], 0)

    # --- déroulement complet Round Robin par l'API ---------------------------
    def test_full_round_robin_via_api(self):
        t = self.make_tournament()
        for p in self.players:
            self.client.force_authenticate(p)
            res = self.client.post(f"/api/v1/tournaments/{t.slug}/register/")
            self.assertEqual(res.status_code, 201, res.content)

        # un joueur ne peut pas lancer le tournoi
        self.assertEqual(self.client.post(f"/api/v1/tournaments/{t.slug}/start/").status_code, 403)

        self.client.force_authenticate(self.organizer)
        res = self.client.post(f"/api/v1/tournaments/{t.slug}/start/")
        self.assertEqual(res.json(), {"rounds": 3})  # 4 joueurs → 3 rondes
        t.refresh_from_db()
        self.assertEqual(t.format, Tournament.Format.ROUND_ROBIN)

        for game in Game.objects.filter(round__tournament=t):
            res = self.client.post(
                f"/api/v1/tournaments/{t.slug}/games/{game.id}/result/", {"result": "1-0"}
            )
            self.assertEqual(res.status_code, 200, res.content)

        t.refresh_from_db()
        self.assertEqual(t.status, Tournament.Status.FINISHED)
        table = self.client.get(f"/api/v1/tournaments/{t.slug}/standings/").json()
        self.assertEqual(sum(r["points"] for r in table), 6)  # 6 parties, 1 point chacune
        self.assertEqual(table[0]["rank"], 1)

    # --- suisse ----------------------------------------------------------------
    def test_swiss_rounds(self):
        t = self.make_tournament(format=Tournament.Format.SWISS, swiss_rounds=2, max_players=5)
        extra = User.objects.create_user("j9@test.fr", "Motdepasse123!")
        for p in [*self.players, extra]:
            register_player(t, p)
        start_tournament(t)
        r1 = t.rounds.get()
        self.assertEqual(r1.games.filter(result=Game.Result.BYE).count(), 1)  # 5 joueurs

        self.client.force_authenticate(self.organizer)
        res = self.client.post(f"/api/v1/tournaments/{t.slug}/next-round/")
        self.assertEqual(res.status_code, 400)  # ronde 1 pas terminée

        for g in r1.games.exclude(result=Game.Result.BYE):
            g.result = Game.Result.DRAW
            g.save()
        res = self.client.post(f"/api/v1/tournaments/{t.slug}/next-round/")
        self.assertEqual(res.status_code, 201, res.content)
        self.assertEqual(res.json()["number"], 2)
