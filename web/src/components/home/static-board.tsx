import { PIECES } from "@/components/chess/pieces";

import { cn } from "@/lib/utils";

import { createGame, GAME_TITLE, PLIES } from "./opening";

/**
 * Image de secours (et premier affichage) du héro : la position de mat de la partie jouée,
 * avec le dernier coup en laiton et le roi mat cerclé de rubis.
 * Rendue côté serveur, sans JavaScript : bonne pour le temps d'affichage et l'accessibilité.
 */
const LAST = PLIES.at(-1)!;
const MATED_KING = "e8";

export function StaticBoard() {
  const position = createGame().squaresAt();
  const squares = [];
  for (let rank = 8; rank >= 1; rank--) {
    for (let file = 0; file < 8; file++) {
      const square = `${"abcdefgh"[file]}${rank}`;
      const piece = position.get(square);
      const Icon = piece ? PIECES[piece.kind] : null;
      squares.push(
        <div
          key={square}
          className={cn(
            "relative grid place-items-center",
            (file + rank) % 2 === 1 ? "bg-walnut" : "bg-[#e8dcc4]",
          )}
        >
          {square === LAST.from || square === LAST.to ? (
            <span aria-hidden className="absolute inset-0 bg-brass/35" />
          ) : null}
          {square === MATED_KING ? (
            <span
              aria-hidden
              className="absolute inset-[8%] rounded-full ring-4 ring-ruby/70 ring-inset"
            />
          ) : null}
          {Icon ? (
            <Icon
              className={`relative size-[78%] ${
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
      aria-label={`${GAME_TITLE} : position finale après 17. Td8, échec et mat`}
      className="grid size-full grid-cols-8 grid-rows-8 overflow-hidden rounded-2xl border-4 border-[#3d2c20] shadow-2xl"
    >
      {squares}
    </div>
  );
}
