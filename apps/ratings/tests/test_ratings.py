from datetime import date, timedelta

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.ratings import services
from apps.ratings.models import PlayerRating, RatingChange, Season
from apps.tournaments.models import Game, Tournament
from apps.tournaments.services import register_player, start_tournament
from apps.venues.models import Venue


class EloMathTests(TestCase):
    def test_expected_score_is_symmetric(self):
        a, b = services.expected_score(1400, 1200), services.expected_score(1200, 1400)
        self.assertAlmostEqual(a + b, 1)
        self.assertAlmostEqual(services.expected_score(1200, 1200), 0.5)

    def test_k_factor(self):
        self.assertEqual(services.k_factor(PlayerRating(games_played=5)), 40)
        self.assertEqual(services.k_factor(PlayerRating(games_played=40, peak_rating=1800)), 20)
        self.assertEqual(services.k_factor(PlayerRating(games_played=40, peak_rating=2450)), 10)

    def test_seasons_split_the_year(self):
        spring = services.season_for(date(2027, 3, 10))
        autumn = services.season_for(date(2027, 9, 1))
        self.assertEqual((spring.starts_on, spring.ends_on), (date(2027, 1, 1), date(2027, 6, 30)))
        self.assertEqual((autumn.starts_on, autumn.ends_on), (date(2027, 7, 1), date(2027, 12, 31)))
        self.assertEqual(services.season_for(date(2027, 6, 30)), spring)

    def test_admin_defined_season_is_respected(self):
        custom = Season.objects.create(
            name="Saison spéciale", starts_on=date(2028, 2, 1), ends_on=date(2028, 8, 31)
        )
        self.assertEqual(services.season_for(date(2028, 7, 14)), custom)


class RatingFlowBase(TestCase):
    def setUp(self):
        self.client = APIClient()
        owner = User.objects.create_user("bar@test.fr", "x", role=User.Role.VENUE_OWNER)
        self.paris = Venue.objects.create(
            owner=owner,
            name="Le Fou",
            address="x",
            city="Paris",
            postal_code="75011",
            status=Venue.Status.ACTIVE,
        )
        self.lyon = Venue.objects.create(
            owner=owner,
            name="La Tour",
            address="x",
            city="Lyon",
            postal_code="69001",
            status=Venue.Status.ACTIVE,
        )
        self.organizer = User.objects.create_user("orga@test.fr", "x", role=User.Role.ORGANIZER)
        self.players = [
            User.objects.create_user(
                f"j{i}@test.fr", "x", first_name=f"Joueur{i}", last_name="Durand"
            )
            for i in range(4)
        ]

    def play(self, players, venue=None, title="Blitz"):
        tournament = Tournament.objects.create(
            venue=venue or self.paris,
            organizer=self.organizer,
            title=title,
            starts_at=timezone.now() + timedelta(days=1),
            max_players=8,
            ticket_price_cents=0,
            status=Tournament.Status.PUBLISHED,
        )
        for p in players:
            register_player(tournament, p)
        start_tournament(tournament)
        return tournament

    def result(self, game, result):
        self.client.force_authenticate(self.organizer)
        slug = game.round.tournament.slug
        return self.client.post(
            f"/api/v1/tournaments/{slug}/games/{game.pk}/result/", {"result": result}
        )

    def rating(self, user):
        return PlayerRating.objects.get(user=user).rating


class RatingUpdateTests(RatingFlowBase):
    def test_win_updates_both_players(self):
        t = self.play(self.players[:2])
        game = Game.objects.get(round__tournament=t)
        self.assertEqual(self.result(game, "1-0").status_code, 200)
        self.assertEqual(self.rating(game.white), 1220)
        self.assertEqual(self.rating(game.black), 1180)
        change = RatingChange.objects.get(user=game.white)
        self.assertEqual((change.delta, change.venue, change.color), (20, self.paris, "W"))

    def test_draw_between_equals_changes_nothing(self):
        t = self.play(self.players[:2])
        game = Game.objects.get(round__tournament=t)
        self.result(game, "1/2-1/2")
        self.assertEqual(self.rating(game.white), 1200)
        self.assertEqual(PlayerRating.objects.get(user=game.white).games_played, 1)

    def test_corrected_result_replaces_previous(self):
        t = self.play(self.players[:4])
        game = Game.objects.filter(round__tournament=t).first()
        self.result(game, "1-0")
        self.result(game, "0-1")
        self.assertEqual(self.rating(game.white), 1180)
        self.assertEqual(self.rating(game.black), 1220)
        self.assertEqual(RatingChange.objects.filter(game=game).count(), 2)
        self.assertEqual(PlayerRating.objects.get(user=game.white).games_played, 1)

    def test_bye_is_not_rated(self):
        t = self.play(self.players[:3])
        bye = Game.objects.filter(round__tournament=t, black__isnull=True).first()
        self.assertIsNotNone(bye)
        services.apply_game(bye)
        self.assertFalse(RatingChange.objects.filter(game=bye).exists())


class LeaderboardAndStatsTests(RatingFlowBase):
    def setUp(self):
        super().setUp()
        a, b, c, _ = self.players
        t1 = self.play([a, b], venue=self.paris, title="Paris")
        self.result(Game.objects.get(round__tournament=t1), "1-0")
        t2 = self.play([b, c], venue=self.lyon, title="Lyon")
        self.game_lyon = Game.objects.get(round__tournament=t2)
        self.result(self.game_lyon, "1-0")

    def board(self, **params):
        return APIClient().get("/api/v1/ratings/leaderboard/", params).data

    def test_general_leaderboard_ranks_by_elo(self):
        data = self.board()
        self.assertEqual([r["rank"] for r in data["results"]], [1, 2, 3])
        ratings = [r["rating"] for r in data["results"]]
        self.assertEqual(ratings, sorted(ratings, reverse=True))
        self.assertNotIn("@", str(data))  # jamais d'email en public
        self.assertEqual(data["results"][0]["name"].split()[1], "D.")

    def test_filter_by_venue_and_city(self):
        paris = {r["public_id"] for r in self.board(venue=self.paris.slug)["results"]}
        self.assertEqual(paris, {str(self.players[0].public_id), str(self.players[1].public_id)})
        lyon = self.board(city="lyon")["results"]
        self.assertEqual(len(lyon), 2)
        self.assertEqual({r["games"] for r in lyon}, {1})

    def test_current_season(self):
        self.assertEqual(self.board(season="current")["count"], 3)
        empty = Season.objects.create(
            name="Ancienne", starts_on=date(2020, 1, 1), ends_on=date(2020, 6, 30)
        )
        self.assertEqual(self.board(season=empty.pk)["count"], 0)

    def test_player_stats(self):
        b = self.players[1]
        res = APIClient().get(f"/api/v1/ratings/players/{b.public_id}/")
        self.assertEqual(res.status_code, 200)
        data = res.data
        self.assertEqual(data["overall"]["games"], 2)
        self.assertEqual(data["tournaments"], 2)
        self.assertEqual(len(data["history"]), 2)
        self.assertEqual(data["most_frequent_opponent"]["games"], 1)
        self.assertNotIn("@", str(data))
        by_color = data["as_white"]["games"] + data["as_black"]["games"]
        self.assertEqual(by_color, 2)

    def test_unknown_or_deleted_player_is_404(self):
        import uuid

        self.assertEqual(
            APIClient().get(f"/api/v1/ratings/players/{uuid.uuid4()}/").status_code, 404
        )
        gone = self.players[3]
        gone.is_active = False
        gone.save()
        self.assertEqual(
            APIClient().get(f"/api/v1/ratings/players/{gone.public_id}/").status_code, 404
        )

    def test_tournament_standings_hide_emails(self):
        slug = self.game_lyon.round.tournament.slug
        data = APIClient().get(f"/api/v1/tournaments/{slug}/standings/").data
        self.assertNotIn("@", str(data))
        rounds = APIClient().get(f"/api/v1/tournaments/{slug}/rounds/").data
        self.assertNotIn("@", str(rounds))


class PublicNameTests(TestCase):
    def test_public_name_variants(self):
        self.assertEqual(User(first_name="Alice", last_name="Martin").public_name, "Alice M.")
        self.assertEqual(User(first_name="Alice").public_name, "Alice")
        self.assertEqual(User(pk=7, email="a@b.fr").public_name, "Joueur #7")
        self.assertEqual(
            User(first_name="A", deleted_at=timezone.now()).public_name, "Joueur supprimé"
        )
