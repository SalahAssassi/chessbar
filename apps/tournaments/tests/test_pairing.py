from itertools import combinations

from django.test import SimpleTestCase

from apps.tournaments.pairing import SwissPlayer, round_robin_schedule, swiss_pairings


class RoundRobinTests(SimpleTestCase):
    def check_schedule(self, n):
        players = list(range(1, n + 1))
        rounds = round_robin_schedule(players)
        self.assertEqual(len(rounds), n - 1 if n % 2 == 0 else n)
        met = set()
        for pairings in rounds:
            seated = [p for pair in pairings for p in pair if p is not None]
            self.assertEqual(len(seated), len(set(seated)), "un joueur joue 2 fois dans la ronde")
            for w, b in pairings:
                if b is not None:
                    met.add(frozenset((w, b)))
        self.assertEqual(met, {frozenset(c) for c in combinations(players, 2)})

    def test_even_and_odd(self):
        for n in (2, 3, 4, 5, 6, 7, 8):
            with self.subTest(n=n):
                self.check_schedule(n)

    def test_colors_roughly_balanced(self):
        rounds = round_robin_schedule(list(range(8)))
        whites = dict.fromkeys(range(8), 0)
        for pairings in rounds:
            for w, _ in pairings:
                whites[w] += 1
        for count in whites.values():
            self.assertIn(count, (3, 4))  # 7 parties : 3 ou 4 fois les blancs


class SwissTests(SimpleTestCase):
    def test_no_rematch_and_one_bye(self):
        players = [SwissPlayer(id=i, rating=2000 - i) for i in range(5)]
        players[0].opponents = {1}
        players[1].opponents = {0}
        pairs = swiss_pairings(players)
        self.assertEqual(sum(1 for _, b in pairs if b is None), 1)
        self.assertNotIn({0, 1}, [{w, b} for w, b in pairs if b is not None])

    def test_same_score_paired_together(self):
        players = [SwissPlayer(id=i, score=s) for i, s in enumerate([2, 2, 0, 0])]
        pairs = {frozenset(p) for p in swiss_pairings(players)}
        self.assertIn(frozenset({0, 1}), pairs)
        self.assertIn(frozenset({2, 3}), pairs)
