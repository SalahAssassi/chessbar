import { useState } from 'react';
import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';

import { AppText } from '@/components/ui';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatDate } from '@/lib/format';
import { eloChart } from '@/lib/player';

const HEIGHT = 180;
const PAD = { top: 16, right: 44, bottom: 24, left: 12 };

/** Évolution de l'Elo : une courbe laiton, la dernière valeur étiquetée, résumé pour VoiceOver. */
export function EloChart({ history }: { history: { played_at: string; rating: number }[] }) {
  const t = useTheme();
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));

  if (history.length < 2) {
    return (
      <AppText variant="muted">
        L&apos;évolution de ton Elo s&apos;affichera après deux parties classées.
      </AppText>
    );
  }

  const first = history[0];
  const last = history[history.length - 1];
  const { points, min, max } = width
    ? eloChart(history, width, HEIGHT, PAD)
    : { points: [], min: 0, max: 0 };
  const end = points[points.length - 1];

  return (
    <View
      onLayout={onLayout}
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Évolution de l'Elo : de ${first.rating} le ${formatDate(first.played_at)} à ${last.rating} le ${formatDate(last.played_at)}, sur ${history.length} parties.`}
      style={styles.box}
    >
      {width ? (
        <Svg width={width} height={HEIGHT}>
          {[min, max].map((v, i) => {
            const y = i === 0 ? HEIGHT - PAD.bottom : PAD.top;
            return (
              <Line
                key={v}
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y}
                y2={y}
                stroke={t.border}
                strokeWidth={1}
              />
            );
          })}
          <Polyline
            points={points.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="none"
            stroke={t.accent}
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <Circle cx={end.x} cy={end.y} r={4} fill={t.accent} />
          <SvgText x={end.x + 8} y={end.y + 4} fill={t.text} fontSize={13} fontFamily={Fonts.bold}>
            {last.rating}
          </SvgText>
          <SvgText x={PAD.left} y={HEIGHT - 6} fill={t.textMuted} fontSize={11}>
            {formatDate(first.played_at)}
          </SvgText>
          <SvgText
            x={width - PAD.right}
            y={HEIGHT - 6}
            fill={t.textMuted}
            fontSize={11}
            textAnchor="end"
          >
            {formatDate(last.played_at)}
          </SvgText>
        </Svg>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({ box: { height: HEIGHT, width: '100%' } });
