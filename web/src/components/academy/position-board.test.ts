import { describe, expect, it } from "vitest";

import { gameFrom, toFrenchSan } from "./position-board";

describe("gameFrom", () => {
  it("lit une FEN valide et refuse une FEN illisible", () => {
    const game = gameFrom("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
    expect(game?.moves()).toHaveLength(20);
    expect(gameFrom("pas une fen")).toBeNull();
  });

  it("refuse un coup illégal", () => {
    const game = gameFrom("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1")!;
    expect(() => game.move({ from: "e2", to: "e5" })).toThrow();
    expect(game.move({ from: "e2", to: "e4" }).san).toBe("e4");
  });
});

describe("toFrenchSan", () => {
  it("traduit les pièces en notation française", () => {
    expect(["Rc4", "Nf3", "Bxe5+", "Qd1#", "Kg1", "e8=Q", "O-O", "exd5"].map(toFrenchSan)).toEqual([
      "Tc4",
      "Cf3",
      "Fxe5+",
      "Dd1#",
      "Rg1",
      "e8=D",
      "O-O",
      "exd5",
    ]);
  });
});
