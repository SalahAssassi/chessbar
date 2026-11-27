/**
 * Ouverture jouée en boucle sur l'échiquier de l'accueil (partie italienne, sans prise).
 * Logique pure : position de chaque pièce à un instant donné, sans dépendance à three.js.
 */

export type PieceKind = "pawn" | "rook" | "knight" | "bishop" | "queen" | "king";
export type PieceColor = "white" | "black";
export type Piece = { id: string; kind: PieceKind; color: PieceColor; square: string };
export type Placement = { x: number; z: number; lift: number };

const BACK_RANK: PieceKind[] = [
  "rook",
  "knight",
  "bishop",
  "queen",
  "king",
  "bishop",
  "knight",
  "rook",
];
const FILES = "abcdefgh";

export const MOVES: [from: string, to: string][] = [
  ["e2", "e4"],
  ["e7", "e5"],
  ["g1", "f3"],
  ["b8", "c6"],
  ["f1", "c4"],
  ["f8", "c5"],
  ["c2", "c3"],
  ["g8", "f6"],
];

export const MOVE_SECONDS = 1.1;
export const BETWEEN_SECONDS = 0.6;
export const END_SECONDS = 2.5;
const STEP = MOVE_SECONDS + BETWEEN_SECONDS;
export const CYCLE_SECONDS = MOVES.length * STEP + END_SECONDS;

export function initialPieces(): Piece[] {
  const pieces: Piece[] = [];
  for (const [color, back, front] of [
    ["white", 1, 2],
    ["black", 8, 7],
  ] as const) {
    FILES.split("").forEach((file, i) => {
      pieces.push({
        id: `${color}-${file}${back}`,
        kind: BACK_RANK[i],
        color,
        square: `${file}${back}`,
      });
      pieces.push({
        id: `${color}-${file}${front}`,
        kind: "pawn",
        color,
        square: `${file}${front}`,
      });
    });
  }
  return pieces;
}

/** Case → coordonnées 3D (une case = 1 unité, blancs côté caméra). */
export function squareToXZ(square: string): { x: number; z: number } {
  const file = FILES.indexOf(square[0]);
  const rank = Number(square[1]);
  if (file < 0 || !(rank >= 1 && rank <= 8)) throw new Error(`Case invalide : ${square}`);
  return { x: file - 3.5, z: 4.5 - rank };
}

const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);

/** Position de chaque pièce (par identifiant) à l'instant `seconds` de la boucle. */
export function placementsAt(pieces: Piece[], seconds: number): Map<string, Placement> {
  const t = ((seconds % CYCLE_SECONDS) + CYCLE_SECONDS) % CYCLE_SECONDS;
  const occupant = new Map(pieces.map((p) => [p.square, p]));
  const where = new Map(pieces.map((p) => [p.id, p.square]));
  const done = Math.min(Math.floor(t / STEP), MOVES.length);
  for (const [from, to] of MOVES.slice(0, done)) {
    const piece = occupant.get(from);
    if (!piece) continue;
    occupant.delete(from);
    occupant.set(to, piece);
    where.set(piece.id, to);
  }
  const result = new Map<string, Placement>();
  for (const piece of pieces) {
    const { x, z } = squareToXZ(where.get(piece.id)!);
    result.set(piece.id, { x, z, lift: 0 });
  }
  if (done < MOVES.length) {
    const progress = Math.min((t - done * STEP) / MOVE_SECONDS, 1);
    const [from, to] = MOVES[done];
    const piece = occupant.get(from);
    if (piece) {
      const a = squareToXZ(from);
      const b = squareToXZ(to);
      const p = ease(progress);
      const hop = piece.kind === "knight" ? 0.9 : 0.35;
      result.set(piece.id, {
        x: a.x + (b.x - a.x) * p,
        z: a.z + (b.z - a.z) * p,
        lift: Math.sin(Math.PI * progress) * hop,
      });
    }
  }
  return result;
}
