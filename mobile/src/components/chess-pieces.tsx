import Svg, { Circle, Path } from 'react-native-svg';

/**
 * Pièces d'échecs dessinées pour ChessBar (mêmes silhouettes 48×48 que le site,
 * web/src/components/chess/pieces.tsx) : aucun asset tiers.
 */
const BASE = 'M11 40h26a2 2 0 0 1 2 2v2H9v-2a2 2 0 0 1 2-2Z';

function Shapes({ type, eye }: { type: string; eye: string }) {
  switch (type) {
    case 'p':
      return (
        <>
          <Circle cx={24} cy={13} r={6} />
          <Path d="M18 22h12l-2 4h-8Zm2 6h8c0 4 3 7 5 10H15c2-3 5-6 5-10Z" />
        </>
      );
    case 'r':
      return (
        <>
          <Path d="M13 6h5v4h3V6h6v4h3V6h5v9l-3 3H16l-3-3Z" />
          <Path d="M17 20h14l1 14H16Z" />
          <Path d="M14 36h20v3H14Z" />
        </>
      );
    case 'n':
      return (
        <>
          <Path d="M17 38c0-6 4-9 6-13-3 1-6 2-8 5l-4-3c2-7 6-12 11-15l2-5 3 4c7 2 11 9 11 18v9Z" />
          <Circle cx={26} cy={15} r={1.6} fill={eye} />
        </>
      );
    case 'b':
      return (
        <>
          <Circle cx={24} cy={5.5} r={2.5} />
          <Path d="M24 9c5 4 8 9 8 14 0 4-3 7-8 7s-8-3-8-7c0-5 3-10 8-14Zm2 5-5 7 2 1 4-6Z" />
          <Path d="M18 32h12l3 6H15Z" />
        </>
      );
    case 'q':
      return (
        <>
          {[9, 17, 24, 31, 39].map((cx, i) => (
            <Circle key={cx} cx={cx} cy={[11, 7, 5, 7, 11][i]} r={2.5} />
          ))}
          <Path d="m9 14 6 12 3-14 6 13 6-13 3 14 6-12-4 20H13Z" />
          <Path d="M14 36h20v3H14Z" />
        </>
      );
    default:
      return (
        <>
          <Path d="M22.5 2h3v4h4v3h-4v4h-3V9h-4V6h4Z" />
          <Path d="M24 14c6 0 12 3 12 9 0 5-4 9-6 12H18c-2-3-6-7-6-12 0-6 6-9 12-9Z" />
          <Path d="M15 36h18v3H15Z" />
        </>
      );
  }
}

/** Pièce blanche (ivoire cerclé d'encre) ou noire (encre cerclée d'ivoire), lisible sur les deux cases. */
export function ChessPiece({
  type,
  color,
  size,
}: {
  type: string;
  color: 'w' | 'b';
  size: number;
}) {
  const fill = color === 'w' ? '#F4EFE6' : '#0F1115';
  const stroke = color === 'w' ? '#0F1115' : '#F4EFE6';
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill={fill}
      stroke={stroke}
      strokeWidth={1.4}
    >
      <Shapes type={type} eye={stroke} />
      <Path d={BASE} />
    </Svg>
  );
}
