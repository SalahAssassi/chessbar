import type { SVGProps } from "react";

/**
 * Pièces d'échecs stylisées, dessinées pour ChessBar (aucun asset tiers).
 * Silhouettes simples sur une grille 48×48, couleur via `currentColor`.
 */
type PieceProps = SVGProps<SVGSVGElement> & { title?: string };

function Piece({ title, children, ...props }: PieceProps & { children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="currentColor"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      {...props}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}

const Base = () => <path d="M11 40h26a2 2 0 0 1 2 2v2H9v-2a2 2 0 0 1 2-2Z" />;

export function Pawn(props: PieceProps) {
  return (
    <Piece {...props}>
      <circle cx="24" cy="13" r="6" />
      <path d="M18 22h12l-2 4h-8Zm2 6h8c0 4 3 7 5 10H15c2-3 5-6 5-10Z" />
      <Base />
    </Piece>
  );
}

export function Rook(props: PieceProps) {
  return (
    <Piece {...props}>
      <path d="M13 6h5v4h3V6h6v4h3V6h5v9l-3 3H16l-3-3Z" />
      <path d="M17 20h14l1 14H16Z" />
      <path d="M14 36h20v3H14Z" />
      <Base />
    </Piece>
  );
}

export function Knight(props: PieceProps) {
  return (
    <Piece {...props}>
      <path d="M17 38c0-6 4-9 6-13-3 1-6 2-8 5l-4-3c2-7 6-12 11-15l2-5 3 4c7 2 11 9 11 18v9Z" />
      <circle cx="26" cy="15" r="1.6" fill="var(--background, #0f1115)" />
      <Base />
    </Piece>
  );
}

export function Bishop(props: PieceProps) {
  return (
    <Piece {...props}>
      <circle cx="24" cy="5.5" r="2.5" />
      <path d="M24 9c5 4 8 9 8 14 0 4-3 7-8 7s-8-3-8-7c0-5 3-10 8-14Zm2 5-5 7 2 1 4-6Z" />
      <path d="M18 32h12l3 6H15Z" />
      <Base />
    </Piece>
  );
}

export function Queen(props: PieceProps) {
  return (
    <Piece {...props}>
      <circle cx="9" cy="11" r="2.5" />
      <circle cx="17" cy="7" r="2.5" />
      <circle cx="24" cy="5" r="2.5" />
      <circle cx="31" cy="7" r="2.5" />
      <circle cx="39" cy="11" r="2.5" />
      <path d="m9 14 6 12 3-14 6 13 6-13 3 14 6-12-4 20H13Z" />
      <path d="M14 36h20v3H14Z" />
      <Base />
    </Piece>
  );
}

export function King(props: PieceProps) {
  return (
    <Piece {...props}>
      <path d="M22.5 2h3v4h4v3h-4v4h-3V9h-4V6h4Z" />
      <path d="M24 14c6 0 12 3 12 9 0 5-4 9-6 12H18c-2-3-6-7-6-12 0-6 6-9 12-9Z" />
      <path d="M15 36h18v3H15Z" />
      <Base />
    </Piece>
  );
}

export const PIECES = {
  pawn: Pawn,
  rook: Rook,
  knight: Knight,
  bishop: Bishop,
  queen: Queen,
  king: King,
};
