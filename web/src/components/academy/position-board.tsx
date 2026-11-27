"use client";

import { Chess } from "chess.js";
import { ChevronLeftIcon, ChevronRightIcon, RefreshCwIcon, RotateCcwIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Chessboard } from "react-chessboard";

import { Button } from "@/components/ui/button";
import type { FenPosition } from "@/lib/types";

/** Partie chess.js depuis une FEN, ou `null` si la FEN est illisible. */
export function gameFrom(fen: string): Chess | null {
  try {
    return new Chess(fen);
  } catch {
    return null;
  }
}

const FRENCH_PIECES: Record<string, string> = { K: "R", Q: "D", R: "T", B: "F", N: "C" };

/** Notation algébrique française : Rc4 → Tc4, Nf3 → Cf3, e8=Q → e8=D. */
export function toFrenchSan(san: string): string {
  return san.replace(/[KQRBN]/g, (letter) => FRENCH_PIECES[letter]);
}

/**
 * Échiquier des positions d'une leçon : on passe d'une position à l'autre,
 * et on peut y jouer des coups (légaux uniquement) pour s'entraîner.
 */
export function PositionBoard({ positions }: { positions: FenPosition[] }) {
  const [index, setIndex] = useState(0);
  const [orientation, setOrientation] = useState<"white" | "black">("white");
  const [moves, setMoves] = useState<string[]>([]);
  const start = positions[index];
  const game = useMemo(() => {
    const g = gameFrom(start.fen);
    for (const san of moves) g?.move(san);
    return g;
  }, [start.fen, moves]);

  const go = (next: number) => {
    setIndex(next);
    setMoves([]);
  };

  if (!game) {
    return <p className="text-sm text-destructive">Position illisible ({start.fen}).</p>;
  }

  function onPieceDrop({
    sourceSquare,
    targetSquare,
  }: {
    sourceSquare: string;
    targetSquare: string | null;
  }) {
    if (!targetSquare) return false;
    const trial = gameFrom(game!.fen());
    try {
      const move = trial?.move({ from: sourceSquare, to: targetSquare, promotion: "q" });
      if (!move) return false;
      setMoves((list) => [...list, move.san]); // SAN anglaise : rejouée telle quelle par chess.js
      return true;
    } catch {
      return false; // coup illégal : la pièce revient à sa case
    }
  }

  const turn = game.turn() === "w" ? "Trait aux blancs" : "Trait aux noirs";
  const status = game.isCheckmate()
    ? "Échec et mat !"
    : game.isStalemate()
      ? "Pat."
      : game.isCheck()
        ? `${turn} — échec !`
        : turn;

  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,420px)_1fr]">
      <div className="space-y-2">
        <div className="overflow-hidden rounded-lg border-4 border-[#3d2c20]">
          <Chessboard
            options={{
              id: "lecon",
              position: game.fen(),
              boardOrientation: orientation,
              onPieceDrop,
              darkSquareStyle: { backgroundColor: "#6b4f3a" },
              lightSquareStyle: { backgroundColor: "#e8dcc4" },
              // Coordonnées lisibles : contraste suffisant sur chaque couleur de case
              darkSquareNotationStyle: { color: "#f4efe6" },
              lightSquareNotationStyle: { color: "#4a3626" },
            }}
          />
        </div>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {status}
        </p>
      </div>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            aria-label="Position précédente"
            disabled={index === 0}
            onClick={() => go(index - 1)}
          >
            <ChevronLeftIcon />
          </Button>
          <span className="text-sm tabular-nums">
            Position {index + 1} / {positions.length}
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Position suivante"
            disabled={index === positions.length - 1}
            onClick={() => go(index + 1)}
          >
            <ChevronRightIcon />
          </Button>
          <Button variant="ghost" onClick={() => setMoves([])} disabled={!moves.length}>
            <RotateCcwIcon aria-hidden /> Revenir à la position
          </Button>
          <Button
            variant="ghost"
            onClick={() => setOrientation((o) => (o === "white" ? "black" : "white"))}
          >
            <RefreshCwIcon aria-hidden /> Tourner l&apos;échiquier
          </Button>
        </div>
        {start.comment ? <p className="whitespace-pre-line">{start.comment}</p> : null}
        <div>
          <p className="text-sm text-muted-foreground">
            Joue les coups en faisant glisser les pièces.
          </p>
          {moves.length ? (
            <p className="font-mono text-sm" aria-label="Coups joués">
              {moves.map(toFrenchSan).join(" ")}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
