/**
 * Partie jouée en boucle sur l'échiquier de l'accueil : la « partie de l'Opéra »
 * (Paul Morphy contre le duc de Brunswick et le comte Isouard, Paris, 1858), du premier
 * coup jusqu'au mat, avec prises, grand roque et échecs.
 *
 * Logique pure, sans three.js : position de chaque pièce et état de l'affichage à un
 * instant donné. Les coups sont vérifiés avec chess.js dans les tests.
 */

export type PieceKind = "pawn" | "rook" | "knight" | "bishop" | "queen" | "king";
export type PieceColor = "white" | "black";
export type Piece = { id: string; kind: PieceKind; color: PieceColor; square: string };
/** Position 3D d'une pièce : `scale` < 1 pour les pièces prises posées hors de l'échiquier. */
export type Placement = { x: number; z: number; lift: number; scale: number };

export type Ply = {
  san: string;
  from: string;
  to: string;
  /** Tour déplacée en même temps que le roi lors d'un roque. */
  rook?: [from: string, to: string];
};

export const GAME_TITLE = "Partie de l'Opéra · Morphy, Paris 1858";

// prettier-ignore
export const PLIES: Ply[] = [
  { san: "e4", from: "e2", to: "e4" }, { san: "e5", from: "e7", to: "e5" },
  { san: "Nf3", from: "g1", to: "f3" }, { san: "d6", from: "d7", to: "d6" },
  { san: "d4", from: "d2", to: "d4" }, { san: "Bg4", from: "c8", to: "g4" },
  { san: "dxe5", from: "d4", to: "e5" }, { san: "Bxf3", from: "g4", to: "f3" },
  { san: "Qxf3", from: "d1", to: "f3" }, { san: "dxe5", from: "d6", to: "e5" },
  { san: "Bc4", from: "f1", to: "c4" }, { san: "Nf6", from: "g8", to: "f6" },
  { san: "Qb3", from: "f3", to: "b3" }, { san: "Qe7", from: "d8", to: "e7" },
  { san: "Nc3", from: "b1", to: "c3" }, { san: "c6", from: "c7", to: "c6" },
  { san: "Bg5", from: "c1", to: "g5" }, { san: "b5", from: "b7", to: "b5" },
  { san: "Nxb5", from: "c3", to: "b5" }, { san: "cxb5", from: "c6", to: "b5" },
  { san: "Bxb5+", from: "c4", to: "b5" }, { san: "Nbd7", from: "b8", to: "d7" },
  { san: "O-O-O", from: "e1", to: "c1", rook: ["a1", "d1"] }, { san: "Rd8", from: "a8", to: "d8" },
  { san: "Rxd7", from: "d1", to: "d7" }, { san: "Rxd7", from: "d8", to: "d7" },
  { san: "Rd1", from: "h1", to: "d1" }, { san: "Qe6", from: "e7", to: "e6" },
  { san: "Bxd7+", from: "b5", to: "d7" }, { san: "Nxd7", from: "f6", to: "d7" },
  { san: "Qb8+", from: "b3", to: "b8" }, { san: "Nxb8", from: "d7", to: "b8" },
  { san: "Rd8#", from: "d1", to: "d8" },
];

/** Durées (secondes) : déplacement d'une pièce, pause, mat affiché, remise en place. */
export const MOVE_SECONDS = 0.9;
export const BETWEEN_SECONDS = 0.55;
export const END_SECONDS = 4;
export const RESET_SECONDS = 2.2;
const STEP = MOVE_SECONDS + BETWEEN_SECONDS;
const PLAY_SECONDS = PLIES.length * STEP;
export const CYCLE_SECONDS = PLAY_SECONDS + END_SECONDS + RESET_SECONDS;

/** Pièce prise : elle glisse hors de l'échiquier dans la seconde moitié du coup. */
const CAPTURE_START = 0.45;
const TRAY_SCALE = 0.55;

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

/**
 * Rangement des pièces prises, derrière l'échiquier (côté le plus visible depuis la
 * caméra) : pièces blanches à gauche, pièces noires à droite.
 */
export function trayXZ(color: PieceColor, index: number): { x: number; z: number } {
  const offset = 0.75 + index * 0.62;
  return { x: color === "white" ? -offset : offset, z: -5 };
}

/** Emplacement d'une pièce après un coup : une case, ou une place dans le rangement. */
type Spot = { square: string } | { tray: number; color: PieceColor };

function spotXZ(spot: Spot) {
  return "square" in spot ? squareToXZ(spot.square) : trayXZ(spot.color, spot.tray);
}

function spotPlacement(spot: Spot): Placement {
  return { ...spotXZ(spot), lift: 0, scale: "square" in spot ? 1 : TRAY_SCALE };
}

type Snapshot = Map<string, Spot>;

/** Rôle de chaque pièce qui bouge pendant un demi-coup. */
type PlyMotion = { mover: string; rook?: string; captured?: string };

function buildTimeline(pieces: Piece[]) {
  const occupant = new Map(pieces.map((p) => [p.square, p]));
  const trays = { white: 0, black: 0 };
  let current: Snapshot = new Map(pieces.map((p) => [p.id, { square: p.square }]));
  const snapshots: Snapshot[] = [current];
  const motions: PlyMotion[] = [];

  for (const ply of PLIES) {
    const next: Snapshot = new Map(current);
    const mover = occupant.get(ply.from);
    if (!mover) throw new Error(`Aucune pièce en ${ply.from} pour ${ply.san}`);
    const motion: PlyMotion = { mover: mover.id };
    const taken = occupant.get(ply.to);
    if (taken) {
      next.set(taken.id, { tray: trays[taken.color]++, color: taken.color });
      motion.captured = taken.id;
    }
    occupant.delete(ply.from);
    occupant.set(ply.to, mover);
    next.set(mover.id, { square: ply.to });
    if (ply.rook) {
      const [from, to] = ply.rook;
      const rook = occupant.get(from)!;
      occupant.delete(from);
      occupant.set(to, rook);
      next.set(rook.id, { square: to });
      motion.rook = rook.id;
    }
    snapshots.push(next);
    motions.push(motion);
    current = next;
  }
  return { snapshots, motions };
}

const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
const clamp01 = (p: number) => Math.min(Math.max(p, 0), 1);

function glide(a: Placement, b: Placement, progress: number, hop: number): Placement {
  const p = ease(progress);
  return {
    x: a.x + (b.x - a.x) * p,
    z: a.z + (b.z - a.z) * p,
    lift: Math.sin(Math.PI * progress) * hop,
    scale: a.scale + (b.scale - a.scale) * p,
  };
}

export type GamePhase = "play" | "end" | "reset";

export type GameState = {
  phase: GamePhase;
  /** Nombre de demi-coups commencés (le coup en cours est compté). */
  played: number;
  /** Dernier coup commencé, ou null avant le premier et pendant la remise en place. */
  last: Ply | null;
  /** Avancement du dernier coup (0 → 1). */
  progress: number;
};

/** Ramène un instant quelconque dans la boucle. */
function loop(seconds: number) {
  return ((seconds % CYCLE_SECONDS) + CYCLE_SECONDS) % CYCLE_SECONDS;
}

export function stateAt(seconds: number): GameState {
  const t = loop(seconds);
  if (t >= PLAY_SECONDS + END_SECONDS) {
    return { phase: "reset", played: PLIES.length, last: null, progress: 1 };
  }
  if (t >= PLAY_SECONDS) {
    return { phase: "end", played: PLIES.length, last: PLIES.at(-1)!, progress: 1 };
  }
  const index = Math.floor(t / STEP);
  const progress = clamp01((t - index * STEP) / MOVE_SECONDS);
  return { phase: "play", played: index + 1, last: PLIES[index], progress };
}

/** Calcule une fois la partie, puis la position de chaque pièce à n'importe quel instant. */
export function createGame(pieces: Piece[] = initialPieces()) {
  const kinds = new Map(pieces.map((p) => [p.id, p.kind]));
  const { snapshots, motions } = buildTimeline(pieces);
  const at = (snapshot: Snapshot) =>
    new Map([...snapshot].map(([id, spot]) => [id, spotPlacement(spot)]));
  const resting = snapshots.map(at);

  function placementsAt(seconds: number): Map<string, Placement> {
    const t = loop(seconds);
    const state = stateAt(t);

    if (state.phase === "reset") {
      // Toutes les pièces regagnent ensemble leur case de départ
      const progress = clamp01((t - PLAY_SECONDS - END_SECONDS) / RESET_SECONDS);
      const from = resting.at(-1)!;
      const to = resting[0];
      return new Map([...to].map(([id, home]) => [id, glide(from.get(id)!, home, progress, 0.5)]));
    }
    if (state.phase === "end") return resting.at(-1)!;

    const index = state.played - 1;
    if (state.progress >= 1) return resting[index + 1]; // pause entre deux coups
    const before = resting[index];
    const after = resting[index + 1];
    const result = new Map(before);
    const { mover, rook, captured } = motions[index];
    const hop = kinds.get(mover) === "knight" ? 0.9 : 0.35;
    result.set(mover, glide(before.get(mover)!, after.get(mover)!, state.progress, hop));
    if (rook) result.set(rook, glide(before.get(rook)!, after.get(rook)!, state.progress, 0.2));
    if (captured) {
      const progress = clamp01((state.progress - CAPTURE_START) / (1 - CAPTURE_START));
      result.set(captured, glide(before.get(captured)!, after.get(captured)!, progress, 0.6));
    }
    return result;
  }

  /** Cases occupées après `plies` demi-coups (par défaut : la position de mat). */
  function squaresAt(plies = PLIES.length): Map<string, Piece> {
    const squares = new Map<string, Piece>();
    for (const piece of pieces) {
      const spot = snapshots[plies].get(piece.id)!;
      if ("square" in spot) squares.set(spot.square, piece);
    }
    return squares;
  }

  /** Case du roi mis en échec par le dernier coup terminé (null s'il n'y a pas d'échec). */
  function checkedKing(state: GameState): string | null {
    if (!state.last || state.progress < 1 || !/[+#]$/.test(state.last.san)) return null;
    // Le roi attaqué est celui du camp qui n'a pas joué le dernier coup
    const color: PieceColor = state.played % 2 === 1 ? "black" : "white";
    for (const [square, piece] of squaresAt(state.played)) {
      if (piece.kind === "king" && piece.color === color) return square;
    }
    return null;
  }

  return { placementsAt, squaresAt, checkedKing };
}

const FRENCH: Record<string, string> = { N: "C", B: "F", R: "T", Q: "D", K: "R" };

/** Coup en notation française : « 13. Txd7 » pour les blancs, « 13… Txd7 » pour les noirs. */
export function frenchMove(plyIndex: number): string {
  const ply = PLIES[plyIndex];
  const san = ply.san.replace(/^[NBRQK]/, (letter) => FRENCH[letter]);
  const number = Math.floor(plyIndex / 2) + 1;
  return plyIndex % 2 === 0 ? `${number}. ${san}` : `${number}… ${san}`;
}
