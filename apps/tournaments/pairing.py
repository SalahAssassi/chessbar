"""Algorithmes d'appariement, indépendants de Django (faciles à tester).

- Round Robin : méthode de Berger (« cercle »), chaque joueur rencontre tous les autres.
- Système suisse : version simplifiée pour le MVP (même score, pas de revanche,
  alternance des couleurs, un exempt par ronde si nombre impair). À remplacer plus
  tard par bbpPairings / JaVaFo pour des tournois homologués FIDE.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Hashable, Optional

Player = Hashable
Pairing = tuple[Player, Optional[Player]]  # (blancs, noirs) — noirs None = exempt


def round_robin_schedule(players: list[Player]) -> list[list[Pairing]]:
    """Toutes les rondes d'un Round Robin (n-1 rondes, ou n si n impair)."""
    if len(players) < 2:
        raise ValueError("Il faut au moins 2 joueurs")
    ring: list[Optional[Player]] = list(players)
    if len(ring) % 2:
        ring.append(None)  # le joueur face à None est exempt
    n = len(ring)
    rounds = []
    for r in range(n - 1):
        pairings = []
        for i in range(n // 2):
            a, b = ring[i], ring[n - 1 - i]
            # alterne les couleurs du premier échiquier à chaque ronde
            white, black = (a, b) if (i == 0 and r % 2 == 0) or (i > 0 and i % 2 == 0) else (b, a)
            if white is None:
                white, black = black, None
            pairings.append((white, black))
        # la paire avec l'exempt va en dernier
        pairings.sort(key=lambda p: p[1] is None)
        rounds.append(pairings)
        ring = [ring[0], ring[-1], *ring[1:-1]]  # rotation, le premier reste fixe
    return rounds


@dataclass
class SwissPlayer:
    id: Player
    score: float = 0.0
    rating: int = 0
    opponents: set = field(default_factory=set)
    colors: list = field(default_factory=list)  # "W" / "B"
    had_bye: bool = False


def _prefers_white(p: SwissPlayer) -> bool:
    return p.colors.count("W") <= p.colors.count("B")


def swiss_pairings(players: list[SwissPlayer]) -> list[Pairing]:
    """Appariement d'une ronde suisse simplifiée."""
    if len(players) < 2:
        raise ValueError("Il faut au moins 2 joueurs")
    ordered = sorted(players, key=lambda p: (-p.score, -p.rating, str(p.id)))

    bye: Optional[SwissPlayer] = None
    if len(ordered) % 2:
        # exempt : le plus faible qui n'a pas encore été exempt
        for p in reversed(ordered):
            if not p.had_bye:
                bye = p
                break
        bye = bye or ordered[-1]
        ordered.remove(bye)

    pairs = _pair(ordered)
    if pairs is None:  # impossible sans revanche : on l'accepte en dernier recours
        pairs = [(ordered[i], ordered[i + 1]) for i in range(0, len(ordered), 2)]

    result: list[Pairing] = []
    for a, b in pairs:
        if _prefers_white(a) and not _prefers_white(b):
            result.append((a.id, b.id))
        elif _prefers_white(b) and not _prefers_white(a):
            result.append((b.id, a.id))
        else:
            result.append((a.id, b.id))
    if bye:
        result.append((bye.id, None))
    return result


def _pair(pool: list[SwissPlayer]):
    """Retour arrière : apparie le premier avec le plus proche adversaire non encore rencontré."""
    if not pool:
        return []
    first, rest = pool[0], pool[1:]
    for i, candidate in enumerate(rest):
        if candidate.id in first.opponents:
            continue
        sub = _pair(rest[:i] + rest[i + 1:])
        if sub is not None:
            return [(first, candidate), *sub]
    return None
