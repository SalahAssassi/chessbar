import { describe, expect, it } from "vitest";

import { formatFenLines, parseFenLines } from "./fen-lines";

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

describe("positions FEN saisies ligne par ligne", () => {
  it("lit FEN et commentaire, ignore les lignes vides", () => {
    expect(parseFenLines(`${START} | Départ | (classique)\n\n  ${START}  `)).toEqual([
      { fen: START, comment: "Départ | (classique)" },
      { fen: START },
    ]);
  });
  it("fait l'aller-retour", () => {
    const positions = [{ fen: START, comment: "Départ" }, { fen: START }];
    expect(parseFenLines(formatFenLines(positions))).toEqual(positions);
  });
});
