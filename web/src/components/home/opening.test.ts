import { describe, expect, it } from "vitest";

import {
  BETWEEN_SECONDS,
  CYCLE_SECONDS,
  initialPieces,
  MOVE_SECONDS,
  MOVES,
  placementsAt,
  squareToXZ,
} from "./opening";

const STEP = MOVE_SECONDS + BETWEEN_SECONDS;

describe("ouverture de l'accueil", () => {
  const pieces = initialPieces();

  it("place les 32 pièces de la position initiale", () => {
    expect(pieces).toHaveLength(32);
    expect(new Set(pieces.map((p) => p.square)).size).toBe(32);
    expect(pieces.find((p) => p.square === "e1")?.kind).toBe("king");
    expect(pieces.find((p) => p.square === "d8")?.kind).toBe("queen");
  });

  it("convertit les cases en coordonnées", () => {
    expect(squareToXZ("a1")).toEqual({ x: -3.5, z: 3.5 });
    expect(squareToXZ("h8")).toEqual({ x: 3.5, z: -3.5 });
    expect(() => squareToXZ("z9")).toThrow();
  });

  it("joue les coups dans l'ordre puis recommence", () => {
    const start = placementsAt(pieces, 0);
    expect(start.get("white-e2")).toEqual({ ...squareToXZ("e2"), lift: 0 });

    const afterTwo = placementsAt(pieces, 2 * STEP);
    expect(afterTwo.get("white-e2")).toMatchObject(squareToXZ("e4"));
    expect(afterTwo.get("black-e7")).toMatchObject(squareToXZ("e5"));

    const end = placementsAt(pieces, MOVES.length * STEP + 0.1);
    expect(end.get("black-g8")).toMatchObject(squareToXZ("f6"));
    expect(end.get("white-f1")).toMatchObject(squareToXZ("c4"));

    const looped = placementsAt(pieces, CYCLE_SECONDS);
    expect(looped.get("white-e2")).toMatchObject(squareToXZ("e2"));
  });

  it("soulève la pièce pendant son déplacement (le cavalier saute plus haut)", () => {
    const pawn = placementsAt(pieces, MOVE_SECONDS / 2).get("white-e2")!;
    const knight = placementsAt(pieces, 2 * STEP + MOVE_SECONDS / 2).get("white-g1")!;
    expect(pawn.lift).toBeGreaterThan(0.3);
    expect(knight.lift).toBeGreaterThan(pawn.lift);
  });
});
