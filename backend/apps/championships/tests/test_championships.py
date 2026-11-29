from datetime import timedelta
from decimal import Decimal

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.championships import services
from apps.championships.admin import OpenFinalForm
from apps.championships.models import Qualification, SeasonFinal
from apps.loyalty.models import UserBadge
from apps.notifications.models import Notification
from apps.ratings.models import PlayerRating, RatingChange, Season
from apps.ticketing.services import grant_tickets, register_with_ticket
from apps.tournaments.models import Game, Registration, Round, Tournament
from apps.tournaments.services import TournamentError, record_result, register_player
from apps.venues.models import Venue


class ChampionshipBase(TestCase):
    def setUp(self):
        self.client = APIClient()
        today = timezone.localdate()
        self.season = Season.objects.create(
            name="Saison test",
            starts_on=today - timedelta(days=200),
            ends_on=today - timedelta(days=20),
        )
        owner = User.objects.create_user("bar@test.fr", "x", role=User.Role.VENUE_OWNER)
        self.admin = User.objects.create_user(
            "admin@test.fr", "x", role=User.Role.ADMIN, is_staff=True
        )
        self.paris_a = self._venue(owner, "Le Fou", "Paris")
        self.paris_b = self._venue(owner, "La Dame", "Paris")
        self.lyon = self._venue(owner, "La Tour", "Lyon")
        self.sparring = User.objects.create_user("sparring@test.fr", "x")
        self._games = {}
        self.next_week = timezone.now() + timedelta(days=7)

    def _venue(self, owner, name, city):
        return Venue.objects.create(
            owner=owner,
            name=name,
            address="x",
            city=city,
            postal_code="75000",
            status=Venue.Status.ACTIVE,
        )

    def player(self, n: int, rating: int, venue: Venue) -> User:
        """Joueur avec un Elo donné et une partie classée dans `venue` pendant la saison."""
        user = User.objects.create_user(
            f"j{n}@test.fr", "x", first_name=f"Joueur{n}", last_name="Martin"
        )
        PlayerRating.objects.create(user=user, rating=rating, peak_rating=rating, games_played=1)
        played_at = timezone.now() - timedelta(days=100)
        if venue.pk not in self._games:
            tournament = Tournament.objects.create(
                venue=venue,
                organizer=self.admin,
                title="Blitz",
                starts_at=played_at,
                status=Tournament.Status.FINISHED,
            )
            self._games[venue.pk] = Round.objects.create(tournament=tournament, number=1)
        game = Game.objects.create(
            round=self._games[venue.pk],
            board=n,
            white=user,
            black=self.sparring,
            result=Game.Result.WHITE_WINS,
        )
        RatingChange.objects.create(
            game=game,
            user=user,
            season=self.season,
            venue=venue,
            color="W",
            score=Decimal("1"),
            opponent=self.sparring,
            opponent_rating=1200,
            rating_before=rating - 10,
            rating_after=rating,
            played_at=played_at,
        )
        return user

    def open_city(self, city="Paris", venue=None, price=500):
        return services.open_final(
            SeasonFinal(kind=SeasonFinal.Kind.CITY_CHAMPIONSHIP, season=self.season, city=city),
            venue=venue or self.paris_a,
            starts_at=self.next_week,
            organizer=self.admin,
            ticket_price_cents=price,
        )

    def open_legends(self, season=None, starts_at=None):
        return services.open_final(
            SeasonFinal(kind=SeasonFinal.Kind.LEGENDS, season=season or self.season),
            venue=self.paris_a,
            starts_at=starts_at or self.next_week,
            organizer=self.admin,
            ticket_price_cents=500,
        )


class QualifierTests(ChampionshipBase):
    def test_city_top_12_by_season_elo(self):
        paris = [
            self.player(i, 1300 + i, self.paris_a if i % 2 else self.paris_b) for i in range(13)
        ]
        self.player(99, 2000, self.lyon)  # autre ville : exclu
        qualifiers = services.city_qualifiers(self.season, "paris")
        self.assertEqual(len(qualifiers), 12)
        self.assertEqual(qualifiers[0].player, paris[12])
        self.assertEqual([q.rank for q in qualifiers], list(range(1, 13)))
        self.assertNotIn(paris[0], [q.player for q in qualifiers])  # 13e

    def test_legends_are_bar_champions_without_duplicates(self):
        best_paris_a = self.player(1, 1500, self.paris_a)
        self.player(2, 1400, self.paris_a)
        best_lyon = self.player(3, 1450, self.lyon)
        # Le meilleur de Paris A joue aussi au bar B : champion des deux, qualifié une fois
        RatingChange.objects.filter(user=best_paris_a).update(venue=self.paris_b)
        self.player(4, 1300, self.paris_a)
        qualifiers = services.legends_qualifiers(self.season)
        players = [q.player for q in qualifiers]
        self.assertEqual(players.count(best_paris_a), 1)
        self.assertIn(best_lyon, players)
        self.assertTrue(all(q.reason == Qualification.Reason.BAR_CHAMPION for q in qualifiers))


class OpenFinalTests(ChampionshipBase):
    def test_open_city_championship_invites_qualifiers(self):
        for i in range(3):
            self.player(i, 1300 + i, self.paris_a)
        final = self.open_city()
        t = final.tournament
        self.assertEqual(t.status, Tournament.Status.PUBLISHED)
        self.assertTrue(t.venue_approved)
        self.assertEqual(t.max_players, 3)
        self.assertEqual(final.qualifications.count(), 3)
        self.assertEqual(
            Notification.objects.filter(kind=Notification.Kind.QUALIFICATION).count(), 3
        )

    def test_rules_checked_before_opening(self):
        self.player(1, 1300, self.paris_a)
        cases = [
            ({"venue": self.lyon}, "ville du championnat"),
            ({}, "au moins 2 joueurs"),
        ]
        for kwargs, message in cases:
            with self.assertRaisesMessage(services.ChampionshipError, message):
                self.open_city(**kwargs)
        self.player(2, 1310, self.paris_a)
        self.open_city()
        with self.assertRaisesMessage(services.ChampionshipError, "existe déjà"):
            self.open_city()

    def test_season_must_be_over(self):
        self.season.ends_on = timezone.localdate()
        self.season.save()
        with self.assertRaisesMessage(services.ChampionshipError, "pas terminée"):
            self.open_city()

    def test_admin_form_reports_errors(self):
        form = OpenFinalForm(
            data={
                "kind": SeasonFinal.Kind.CITY_CHAMPIONSHIP,
                "season": self.season.pk,
                "city": "Paris",
                "venue": self.paris_a.pk,
                "starts_at_0": (timezone.localdate() - timedelta(days=1)).isoformat(),
                "starts_at_1": "20:00",
                "ticket_price_cents": 500,
                "time_control": "5+3",
            }
        )
        self.assertFalse(form.is_valid())
        self.assertIn("futur", str(form.errors))


class RegistrationTests(ChampionshipBase):
    def setUp(self):
        super().setUp()
        self.qualified = [self.player(i, 1400 + i, self.paris_a) for i in range(2)]
        self.final = self.open_city()
        self.outsider = User.objects.create_user("dehors@test.fr", "x")

    def test_only_qualified_players_can_register(self):
        with self.assertRaisesMessage(TournamentError, "réservé aux joueurs qualifiés"):
            register_player(
                self.final.tournament, self.outsider, payment_method=Registration.PaymentMethod.CARD
            )
        grant_tickets(self.outsider, 1)
        self.client.force_authenticate(self.outsider)
        res = self.client.post(
            f"/api/v1/tournaments/{self.final.tournament.slug}/register-with-ticket/"
        )
        self.assertEqual(res.status_code, 400)
        self.assertIn("qualifiés", res.json()["detail"])

    def test_qualified_player_pays_like_a_normal_tournament(self):
        grant_tickets(self.qualified[0], 1)
        registration = register_with_ticket(self.final.tournament, self.qualified[0])
        self.assertEqual(registration.status, Registration.Status.CONFIRMED)
        with self.assertRaises(TournamentError):  # pas d'inscription gratuite
            register_player(self.final.tournament, self.qualified[1])


class LegendsTests(ChampionshipBase):
    def test_winner_becomes_legendary_and_plays_next_legends_free(self):
        a = self.player(1, 1500, self.paris_a)
        b = self.player(2, 1450, self.lyon)
        legends = self.open_legends()
        for p in (a, b):
            grant_tickets(p, 1)
            register_with_ticket(legends.tournament, p)
        from apps.tournaments.services import start_tournament

        start_tournament(legends.tournament)
        game = Game.objects.get(round__tournament=legends.tournament)
        winner = game.black
        record_result(game, Game.Result.BLACK_WINS)

        legends.refresh_from_db()
        self.assertEqual(legends.winner, winner)
        self.assertTrue(
            UserBadge.objects.filter(
                user=winner, badge__code=services.LEGENDARY_BADGE, season=self.season
            ).exists()
        )

        # Saison suivante : le tenant du titre est invité, inscription offerte
        today = timezone.localdate()
        self.season.starts_on, self.season.ends_on = (
            today - timedelta(days=400),
            today - timedelta(days=220),
        )
        self.season.save()
        next_season = Season.objects.create(
            name="Saison suivante",
            starts_on=today - timedelta(days=200),
            ends_on=today - timedelta(days=20),
        )
        newcomer = self.player(3, 1600, self.paris_b)
        RatingChange.objects.filter(user=newcomer).update(season=next_season)
        nxt = self.open_legends(season=next_season, starts_at=self.next_week + timedelta(days=1))
        holder = nxt.qualifications.get(player=winner)
        self.assertEqual(holder.reason, Qualification.Reason.TITLE_HOLDER)
        self.assertTrue(holder.free_entry)
        self.assertFalse(nxt.qualifications.get(player=newcomer).free_entry)

        with self.assertRaisesMessage(TournamentError, "gratuite"):
            register_player(nxt.tournament, winner, payment_method=Registration.PaymentMethod.CARD)
        registration = register_player(nxt.tournament, winner)
        self.assertEqual(registration.status, Registration.Status.CONFIRMED)
        with self.assertRaises(TournamentError):
            register_player(nxt.tournament, newcomer)  # les autres paient


class ApiTests(ChampionshipBase):
    def setUp(self):
        super().setUp()
        self.qualified = [self.player(i, 1400 + i, self.paris_a) for i in range(2)]
        self.final = self.open_city()

    def test_public_list_and_detail(self):
        res = self.client.get("/api/v1/championships/finals/")
        self.assertEqual(res.status_code, 200)
        row = res.json()["results"][0]
        self.assertEqual(row["kind"], "city_championship")
        self.assertEqual(row["qualifiers_count"], 2)
        detail = self.client.get(f"/api/v1/championships/finals/{self.final.pk}/").json()
        self.assertEqual(detail["qualifications"][0]["rank"], 1)
        self.assertNotIn("email", str(detail))  # nom public uniquement (RGPD)

    def test_tournament_shows_final_info(self):
        res = self.client.get(f"/api/v1/tournaments/{self.final.tournament.slug}/")
        self.assertEqual(res.json()["final"]["kind"], "city_championship")

    def test_cancelled_final_is_hidden(self):
        Tournament.objects.filter(pk=self.final.tournament_id).update(
            status=Tournament.Status.CANCELLED
        )
        self.assertEqual(self.client.get("/api/v1/championships/finals/").json()["count"], 0)

    def test_my_qualifications(self):
        url = "/api/v1/championships/finals/mine/"
        self.assertEqual(self.client.get(url).status_code, 401)
        self.client.force_authenticate(self.qualified[0])
        data = self.client.get(url, {"tournament": self.final.tournament.slug}).json()
        self.assertEqual(data["count"], 1)
        self.assertFalse(data["results"][0]["free_entry"])
        outsider = User.objects.create_user("dehors@test.fr", "x")
        self.client.force_authenticate(outsider)
        self.assertEqual(self.client.get(url).json()["count"], 0)
