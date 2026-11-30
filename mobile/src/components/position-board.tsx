import type { Square } from 'chess.js';
import { useMemo, useState } from 'react';
import { type LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';

import { ChessPiece } from '@/components/chess-pieces';
import { AppText, Button } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { FenPosition } from '@/lib/academy';
import {
  boardSquares,
  isDarkSquare,
  legalTargets,
  type Orientation,
  replay,
  squareLabel,
  statusLabel,
  toFrenchSan,
  tryMove,
} from '@/lib/board';

// Couleurs des cases du site : noyer et ivoire chaud, liseré noyer foncé
const DARK = '#6B4F3A';
const LIGHT = '#E8DCC4';
const FRAME = '#3D2C20';
const SELECTED = 'rgba(201, 162, 39, 0.55)';

/**
 * Positions d'une leçon : on passe d'une position à l'autre et on y joue des coups légaux
 * (toucher une pièce, puis sa case d'arrivée). Chaque case est un bouton lu par VoiceOver.
 */
export function PositionBoard({ positions }: { positions: FenPosition[] }) {
  const t = useTheme();
  const [index, setIndex] = useState(0);
  const [moves, setMoves] = useState<string[]>([]);
  const [orientation, setOrientation] = useState<Orientation>('white');
  const [selected, setSelected] = useState<Square | null>(null);
  const [width, setWidth] = useState(0);
  const start = positions[index];
  const game = useMemo(() => replay(start.fen, moves), [start.fen, moves]);
  const targets = useMemo(
    () => (game && selected ? legalTargets(game, selected) : []),
    [game, selected],
  );

  if (!game) {
    return <AppText variant="error">Position illisible ({start.fen}).</AppText>;
  }

  const go = (next: number) => {
    setIndex(next);
    setMoves([]);
    setSelected(null);
  };

  function onSquare(square: Square) {
    if (!game) return;
    if (selected && targets.includes(square)) {
      const san = tryMove(game, selected, square);
      if (san) setMoves((list) => [...list, san]);
      setSelected(null);
      return;
    }
    const piece = game.get(square);
    // Seules les pièces du camp au trait se sélectionnent
    setSelected(piece && piece.color === game.turn() && square !== selected ? square : null);
  }

  const cell = width / 8;
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.floor(e.nativeEvent.layout.width));

  return (
    <View style={styles.stack}>
      <View style={[styles.frame, { borderColor: FRAME }]} onLayout={onLayout}>
        {width
          ? boardSquares(orientation).map((row) => (
              <View key={row[0]} style={styles.row}>
                {row.map((square) => {
                  const piece = game.get(square);
                  const isTarget = targets.includes(square);
                  return (
                    <Pressable
                      key={square}
                      accessibilityRole="button"
                      accessibilityLabel={squareLabel(game, square)}
                      accessibilityState={{ selected: square === selected }}
                      accessibilityHint={isTarget ? 'Jouer ici' : undefined}
                      onPress={() => onSquare(square)}
                      style={[
                        styles.square,
                        {
                          width: cell,
                          height: cell,
                          backgroundColor:
                            square === selected ? SELECTED : isDarkSquare(square) ? DARK : LIGHT,
                        },
                      ]}
                    >
                      {piece ? (
                        <ChessPiece type={piece.type} color={piece.color} size={cell * 0.86} />
                      ) : null}
                      {isTarget ? (
                        <View
                          pointerEvents="none"
                          style={[
                            piece ? styles.capture : styles.dot,
                            piece
                              ? { width: cell - 6, height: cell - 6, borderRadius: cell }
                              : { width: cell / 3.5, height: cell / 3.5, borderRadius: cell },
                          ]}
                        />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ))
          : null}
      </View>
      <AppText variant="muted" accessibilityLiveRegion="polite">
        {statusLabel(game)}
      </AppText>

      <View style={styles.controls}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Position précédente"
          disabled={index === 0}
          onPress={() => go(index - 1)}
          style={[styles.arrow, { borderColor: t.border, opacity: index === 0 ? 0.4 : 1 }]}
        >
          <Text style={[styles.arrowText, { color: t.text }]}>‹</Text>
        </Pressable>
        <AppText style={styles.counter}>
          Position {index + 1} / {positions.length}
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Position suivante"
          disabled={index === positions.length - 1}
          onPress={() => go(index + 1)}
          style={[
            styles.arrow,
            { borderColor: t.border, opacity: index === positions.length - 1 ? 0.4 : 1 },
          ]}
        >
          <Text style={[styles.arrowText, { color: t.text }]}>›</Text>
        </Pressable>
      </View>
      <View style={styles.buttons}>
        <View style={styles.grow}>
          <Button
            label="Revenir à la position"
            variant="outline"
            disabled={!moves.length}
            onPress={() => {
              setMoves([]);
              setSelected(null);
            }}
          />
        </View>
        <View style={styles.grow}>
          <Button
            label="Tourner l'échiquier"
            variant="outline"
            onPress={() => setOrientation((o) => (o === 'white' ? 'black' : 'white'))}
          />
        </View>
      </View>
      {start.comment ? <AppText>{start.comment}</AppText> : null}
      <AppText variant="muted">Touche une pièce, puis la case où la jouer.</AppText>
      {moves.length ? (
        <AppText accessibilityLabel={`Coups joués : ${moves.map(toFrenchSan).join(', ')}`}>
          {moves.map(toFrenchSan).join(' ')}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.sm },
  frame: {
    width: '100%',
    aspectRatio: 1,
    borderWidth: 4,
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row' },
  square: { alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', backgroundColor: 'rgba(15, 17, 21, 0.35)' },
  capture: { position: 'absolute', borderWidth: 3, borderColor: 'rgba(15, 17, 21, 0.45)' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  arrow: {
    width: 44,
    height: 44,
    borderWidth: 1,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: { fontFamily: Fonts.bold, fontSize: 24, lineHeight: 28 },
  counter: { flex: 1, textAlign: 'center', fontVariant: ['tabular-nums'] },
  buttons: { flexDirection: 'row', gap: Spacing.sm },
  grow: { flex: 1 },
});
