import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components/ui';
import { Fonts, Palette, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { dateParts, formatDateTime, plural, priceLabel } from '@/lib/format';
import { appear } from '@/lib/motion';
import { spotsLabel } from '@/lib/tournaments';
import type { Tournament } from '@/lib/types';

/** Émeraude assombrie (#24654A, déjà dans la charte) : contraste 6:1 avec l'ivoire. */
const EMERALD_DARK = '#24654A';

export function SpotsBadge({ tournament }: { tournament: Tournament }) {
  const label = spotsLabel(tournament);
  if (!label) return null;
  const full = tournament.spots_left === 0;
  return (
    <View style={[styles.badge, { backgroundColor: full ? Palette.ruby : EMERALD_DARK }]}>
      <Text style={styles.badgeText}>{label}</Text>
    </View>
  );
}

/** Carte d'un tournoi dans la liste : même contenu que sur le site, pensée pour le doigt. */
export function TournamentCard({ tournament }: { tournament: Tournament }) {
  const t = useTheme();
  const { day, month } = dateParts(tournament.starts_at);
  const price = priceLabel(tournament.ticket_price_cents);
  const spots = spotsLabel(tournament);
  return (
    <Animated.View entering={appear}>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={[
          tournament.title,
          formatDateTime(tournament.starts_at),
          `${tournament.venue.name}, ${tournament.venue.city}`,
          price,
          spots,
        ]
          .filter(Boolean)
          .join(', ')}
        accessibilityHint="Ouvre la fiche du tournoi"
        onPress={() =>
          router.push({ pathname: '/tournois/[slug]', params: { slug: tournament.slug } })
        }
        style={({ pressed }) => [
          styles.card,
          { backgroundColor: t.surface, borderColor: pressed ? t.accent : t.border },
        ]}
      >
        <View style={[styles.date, { borderColor: t.border }]}>
          <Text style={[styles.day, { color: t.accent }]}>{day}</Text>
          <Text style={[styles.month, { color: t.textMuted }]}>{month}</Text>
        </View>
        <View style={styles.body}>
          <View style={styles.titleRow}>
            <AppText variant="label" style={styles.title} numberOfLines={2}>
              {tournament.title}
            </AppText>
            <SpotsBadge tournament={tournament} />
          </View>
          <AppText variant="muted">{formatDateTime(tournament.starts_at)}</AppText>
          <AppText variant="muted">
            {tournament.venue.name}, {tournament.venue.city}
          </AppText>
          <AppText variant="muted">
            {tournament.time_control} · {plural(tournament.max_players, 'joueur')} ·{' '}
            <Text style={{ color: t.text, fontFamily: Fonts.bold }}>{price}</Text>
          </AppText>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: Spacing.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderRadius: Radius.lg,
  },
  date: {
    width: 52,
    height: 56,
    borderWidth: 1,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  day: { fontFamily: Fonts.heading, fontSize: 22, lineHeight: 26 },
  month: { fontFamily: Fonts.medium, fontSize: 11, textTransform: 'uppercase' },
  body: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  title: { flex: 1, fontFamily: Fonts.heading, fontSize: 18, lineHeight: 24 },
  badge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { color: Palette.ivory, fontFamily: Fonts.bold, fontSize: 12 },
});
