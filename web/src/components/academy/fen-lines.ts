import type { FenPosition } from "@/lib/types";

/** Une position par ligne : « FEN | commentaire » (commentaire facultatif). */
export function parseFenLines(text: string): FenPosition[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [fen, ...rest] = line.split("|");
      const comment = rest.join("|").trim();
      return comment ? { fen: fen.trim(), comment } : { fen: fen.trim() };
    });
}

export function formatFenLines(positions: FenPosition[]): string {
  return positions.map((p) => (p.comment ? `${p.fen} | ${p.comment}` : p.fen)).join("\n");
}
