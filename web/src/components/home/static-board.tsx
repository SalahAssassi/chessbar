import { PIECES } from "@/components/chess/pieces";

import { initialPieces, MOVES } from "./opening";

/**
 * Image de secours (et premier affichage) du héro : l'échiquier après l'ouverture jouée.
 * Rendue côté serveur, sans JavaScript : bonne pour le temps d'affichage et l'accessibilité.
 */
function finalPosition() {
  const bySquare = new Map(initialPieces().map((p) => [p.square, p]));
  for (const [from, to] of MOVES) {
    const piece = bySquare.get(from);
    if (piece) {
      bySquare.delete(from);
      bySquare.set(to, piece);
    }
  }
  return bySquare;
}

export function StaticBoard() {
  const position = finalPosition();
  const squares = [];
  for (let rank = 8; rank >= 1; rank--) {
    for (let file = 0; file < 8; file++) {
      const square = `${"abcdefgh"[file]}${rank}`;
      const piece = position.get(square);
      const Icon = piece ? PIECES[piece.kind] : null;
      squares.push(
        <div
          key={square}
          className={`grid place-items-center ${(file + rank) % 2 === 1 ? "bg-walnut" : "bg-[#e8dcc4]"}`}
        >
          {Icon ? (
            <Icon
              className={`size-[78%] ${
                piece!.color === "white"
                  ? "text-ivory drop-shadow-[0_1px_1px_rgba(0,0,0,0.6)]"
                  : "text-ink drop-shadow-[0_1px_0_rgba(244,239,230,0.35)]"
              }`}
            />
          ) : null}
        </div>,
      );
    }
  }
  return (
    <div
      role="img"
      aria-label="Échiquier après une partie italienne : 1.e4 e5 2.Cf3 Cc6 3.Fc4 Fc5 4.c3 Cf6"
      className="grid size-full grid-cols-8 overflow-hidden rounded-2xl border-4 border-[#3d2c20] shadow-2xl"
    >
      {squares}
    </div>
  );
}
