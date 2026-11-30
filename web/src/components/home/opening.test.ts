import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";

import {
  BETWEEN_SECONDS,
  createGame,
  CYCLE_SECONDS,
  END_SECONDS,
  frenchMove,
  initialPieces,
  MOVE_SECONDS,
  PLIES,
  RESET_SECONDS,
  squareToXZ,
  stateAt,
  trayXZ,
} from "./opening";

const KINDS = { p: "pawn", r: "rook", n: "knight", b: "bishop", q: "queen", k: "king" } as const;
const STEP = MOVE_SECONDS + BETWEEN_SECONDS;
const PLAY = PLIES.length * STEP;
/** Instant où le demi-coup `index` (0 = 1. e4) est à mi-chemin. */
const during = (index: number, progress = 0.5) => index * STEP + MOVE_SECONDS * progress;
/** Instant où le demi-coup `index` est terminé (pendant la pause). */
const after = (index: number) => index * STEP + MOVE_SECONDS + BETWEEN_SECONDS / 2;

describe("partie de l'Opéra", () => {
  it("est une partie légale qui se termine par le mat, coup par coup", () => {
    const chess = new Chess();
    for (const ply of PLIES) {
      const move = chess.move(ply.san);
      expect([move.from, move.to]).toEqual([ply.from, ply.to]);
      if (move.isQueensideCastle() || move.isKingsideCastle()) {
        expect(ply.rook).toEqual(move.isQueensideCastle() ? ["a1", "d1"] : ["h1", "f1"]);
      } else {
        expect(ply.rook).toBeUndefined();
      }
    }
    expect(chess.isCheckmate()).toBe(true);
    expect(PLIES).toHaveLength(33);
  });

  it("aboutit à la même position que chess.js", () => {
    const chess = new Chess();
    PLIES.forEach((ply) => chess.move(ply.san));
    const squares = createGame().squaresAt();
    const expected = chess
      .board()
      .flat()
      .filter((cell) => cell !== null);
    expect(squares.size).toBe(expected.length);
    for (const cell of expected) {
      const piece = squares.get(cell.square);
      expect(piece?.color).toBe(cell.color === "w" ? "white" : "black");
      expect(piece?.kind).toBe(KINDS[cell.type]);
    }
  });
});

describe("animation de l'échiquier", () => {
  const pieces = initialPieces();
  const game = createGame(pieces);

  it("place les 32 pièces de la position initiale", () => {
    expect(pieces).toHaveLength(32);
    expect(new Set(pieces.map((p) => p.square)).size).toBe(32);
    const start = game.placementsAt(0);
    expect(start.get("white-e1")).toEqual({ ...squareToXZ("e1"), lift: 0, scale: 1 });
  });

  it("convertit les cases en coordonnées", () => {
    expect(squareToXZ("a1")).toEqual({ x: -3.5, z: 3.5 });
    expect(squareToXZ("h8")).toEqual({ x: 3.5, z: -3.5 });
    expect(() => squareToXZ("z9")).toThrow();
  });

  it("joue les coups dans l'ordre, la pièce se soulève (le cavalier saute plus haut)", () => {
    const pawn = game.placementsAt(during(0)).get("white-e2")!;
    expect(pawn.lift).toBeGreaterThan(0.3);
    const knight = game.placementsAt(during(2)).get("white-g1")!;
    expect(knight.lift).toBeGreaterThan(pawn.lift);
    expect(game.placementsAt(after(0)).get("white-e2")).toMatchObject(squareToXZ("e4"));
  });

  it("sort la pièce prise de l'échiquier vers le rangement", () => {
    // 4. dxe5 : le pion blanc d4 prend le pion noir e5, premier noir rangé
    const tray = { ...trayXZ("black", 0), scale: 0.55, lift: 0 };
    expect(game.placementsAt(during(6, 0.3)).get("black-e7")).toMatchObject(squareToXZ("e5"));
    expect(game.placementsAt(after(6)).get("black-e7")).toEqual(tray);
    expect(game.placementsAt(after(6)).get("white-d2")).toMatchObject(squareToXZ("e5"));
  });

  it("déplace la tour en même temps que le roi au grand roque", () => {
    const castle = PLIES.findIndex((p) => p.san === "O-O-O");
    const mid = game.placementsAt(during(castle));
    expect(mid.get("white-a1")!.x).toBeGreaterThan(squareToXZ("a1").x);
    const done = game.placementsAt(after(castle));
    expect(done.get("white-e1")).toMatchObject(squareToXZ("c1"));
    expect(done.get("white-a1")).toMatchObject(squareToXZ("d1"));
  });

  it("garde le mat affiché, puis remet toutes les pièces à leur place et recommence", () => {
    expect(stateAt(PLAY + 1)).toMatchObject({ phase: "end", played: 33 });
    expect(game.placementsAt(PLAY + 1).get("white-h1")).toMatchObject(squareToXZ("d8"));
    expect(stateAt(PLAY + END_SECONDS + 0.1).phase).toBe("reset");
    const nearlyHome = game.placementsAt(PLAY + END_SECONDS + RESET_SECONDS * 0.99);
    expect(nearlyHome.get("white-h1")!.x).toBeCloseTo(squareToXZ("h1").x, 1);
    expect(game.placementsAt(CYCLE_SECONDS).get("white-h1")).toMatchObject(squareToXZ("h1"));
  });

  it("signale le roi en échec une fois le coup joué", () => {
    const check = PLIES.findIndex((p) => p.san === "Bxb5+");
    expect(game.checkedKing(stateAt(during(check)))).toBeNull();
    expect(game.checkedKing(stateAt(after(check)))).toBe("e8");
    expect(game.checkedKing(stateAt(PLAY + 1))).toBe("e8"); // mat
    expect(game.checkedKing(stateAt(after(0)))).toBeNull();
  });
});

describe("notation française", () => {
  it("numérote les coups et traduit les pièces", () => {
    expect(frenchMove(0)).toBe("1. e4");
    expect(frenchMove(1)).toBe("1… e5");
    expect(frenchMove(2)).toBe("2. Cf3");
    expect(frenchMove(PLIES.length - 1)).toBe("17. Td8#");
    expect(frenchMove(PLIES.findIndex((p) => p.san === "Qb8+"))).toBe("16. Db8+");
  });
});
