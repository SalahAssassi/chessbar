import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { AppText } from '@/components/ui';
import { Palette, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { plural } from '@/lib/format';
import type { PlayerCard as Card } from '@/lib/types';

/** QR code généré sur le téléphone (même bibliothèque que le site), sans service extérieur. */
function QrCode({ value, label }: { value: string; label: string }) {
  const [svg, setSvg] = useState<string>();
  useEffect(() => {
    let alive = true;
    QRCode.toString(value, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' }).then((out) => {
      if (alive) setSvg(out);
    });
    return () => {
      alive = false;
    };
  }, [value]);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={styles.qr}>
      {svg ? <SvgXml xml={svg} width="100%" height="100%" /> : null}
    </View>
  );
}

/** Carte joueur à montrer au bar : le QR code ouvre le profil public sur le site. */
export function PlayerCard({ card }: { card: Card }) {
  const t = useTheme();
  return (
    <View style={[styles.card, { borderColor: Palette.brass, backgroundColor: t.surface }]}>
      <QrCode value={card.profile_url} label="QR code vers mon profil public" />
      <View style={styles.info}>
        <AppText variant="label" style={{ color: t.accent }}>
          ♞ Carte joueur
        </AppText>
        <AppText variant="heading">{card.name}</AppText>
        <AppText variant="muted">Elo {card.rating}</AppText>
        <AppText variant="muted">{plural(card.badges.length, 'badge')}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    borderWidth: 2,
    borderRadius: Radius.lg,
  },
  // Fond blanc : le QR code doit rester lisible par un scanner, même en thème sombre
  qr: { width: 120, height: 120, padding: 4, borderRadius: Radius.md, backgroundColor: '#FFFFFF' },
  info: { flex: 1, gap: 2 },
});
