/** Échiquier des leçons : coups légaux avec chess.js (comme le site), au toucher. */

import { Chess, type Square } from 'chess.js';

export type Orientation = 'white' | 'black';

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

/** Partie chess.js depuis une FEN, ou null si la FEN est illisible. */
export function gameFrom(fen: string): Chess | null {
  try {
    return new Chess(fen);
  } catch {
    return null;
  }
}

/** Partie à la position de départ après les coups joués (SAN anglaise rejouée par chess.js). */
export function replay(fen: string, moves: string[]): Chess | null {
  const game = gameFrom(fen);
  if (!game) return null;
  for (const san of moves) game.move(san);
  return game;
}

/** Les 64 cases dans l'ordre d'affichage (ligne du haut d'abord) selon le côté vu. */
export function boardSquares(orientation: Orientation): Square[][] {
  const ranks = orientation === 'white' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const files = orientation === 'white' ? FILES : [...FILES].reverse();
  return ranks.map((rank) => files.map((file) => `${file}${rank}` as Square));
}

/** Case foncée (a1 l'est, h1 non). */
export function isDarkSquare(square: Square): boolean {
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]);
  return (file + rank) % 2 === 1;
}

/** Cases où la pièce de `from` peut aller (vide si ce n'est pas au camp au trait de jouer). */
export function legalTargets(game: Chess, from: Square): Square[] {
  return game.moves({ square: from, verbose: true }).map((m) => m.to);
}

/** Joue le coup s'il est légal (promotion en dame) et renvoie sa SAN, sinon null. */
export function tryMove(game: Chess, from: Square, to: Square): string | null {
  const trial = new Chess(game.fen());
  try {
    return trial.move({ from, to, promotion: 'q' }).san;
  } catch {
    return null;
  }
}

const FRENCH_PIECES: Record<string, string> = { K: 'R', Q: 'D', R: 'T', B: 'F', N: 'C' };

/** Notation algébrique française : Rc4 → Tc4, Nf3 → Cf3, e8=Q → e8=D. */
export function toFrenchSan(san: string): string {
  return san.replace(/[KQRBN]/g, (letter) => FRENCH_PIECES[letter]);
}

export function statusLabel(game: Chess): string {
  const turn = game.turn() === 'w' ? 'Trait aux blancs' : 'Trait aux noirs';
  if (game.isCheckmate()) return 'Échec et mat !';
  if (game.isStalemate()) return 'Pat.';
  if (game.isCheck()) return `${turn} — échec !`;
  return turn;
}

const PIECE_NAMES: Record<string, string> = {
  p: 'pion',
  n: 'cavalier',
  b: 'fou',
  r: 'tour',
  q: 'dame',
  k: 'roi',
};

/** Libellé VoiceOver d'une case : « e4, pion blanc » ou « e4, vide ». */
export function squareLabel(game: Chess, square: Square): string {
  const piece = game.get(square);
  if (!piece) return `${square}, vide`;
  return `${square}, ${PIECE_NAMES[piece.type]} ${piece.color === 'w' ? 'blanc' : 'noir'}`;
}
