import { useQuery } from '@tanstack/react-query';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { TournamentCard } from '@/components/tournament-card';
import { AppText, ErrorState, LoadingState } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { errorMessage } from '@/lib/api';
import { plural } from '@/lib/format';
import { panelIn, panelOut } from '@/lib/motion';
import { formatDistance, upcomingTournaments, type Venue } from '@/lib/venues';

/** Fiche d'un bar en panneau bas : adresse et prochains tournois (vers la fiche tournoi). */
export function VenuePanel({
  venue,
  distance,
  onClose,
}: {
  venue: Venue;
  distance: number | null;
  onClose: () => void;
}) {
  const t = useTheme();
  const tournaments = useQuery({
    queryKey: ['venue-upcoming', venue.slug],
    queryFn: () => upcomingTournaments(venue.slug),
  });
  const located = venue.latitude !== null && venue.longitude !== null;

  return (
    <Animated.View
      entering={panelIn}
      exiting={panelOut}
      accessibilityViewIsModal
      style={[styles.panel, { backgroundColor: t.background, borderColor: t.border }]}
    >
      <View style={[styles.handle, { backgroundColor: t.border }]} />
      <View style={styles.header}>
        <View style={styles.title}>
          <AppText variant="heading" accessibilityRole="header">
            {venue.name}
          </AppText>
          <AppText variant="muted">
            {[venue.address, `${venue.postal_code} ${venue.city}`.trim()]
              .filter(Boolean)
              .join(', ')}
            {distance !== null ? ` · ${formatDistance(distance)}` : ''}
          </AppText>
          {located ? null : (
            <AppText variant="muted">Position non renseignée sur la carte.</AppText>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fermer la fiche du bar"
          onPress={onClose}
          hitSlop={8}
          style={[styles.close, { borderColor: t.border }]}
        >
          <Text style={[styles.closeText, { color: t.text }]}>✕</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.list}>
        {tournaments.isPending ? (
          <LoadingState label="Chargement des tournois du bar" />
        ) : tournaments.error ? (
          <ErrorState
            message={errorMessage(tournaments.error)}
            error={tournaments.error}
            onRetry={() => tournaments.refetch()}
          />
        ) : !tournaments.data.results.length ? (
          <AppText variant="muted">Aucun tournoi à venir dans ce bar pour le moment.</AppText>
        ) : (
          <>
            <AppText variant="label">
              {plural(tournaments.data.count, 'tournoi à venir', 'tournois à venir')}
            </AppText>
            {tournaments.data.results.map((tournament) => (
              <TournamentCard key={tournament.slug} tournament={tournament} />
            ))}
          </>
        )}
      </ScrollView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '60%',
    borderTopWidth: 1,
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.md,
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginVertical: Spacing.sm,
  },
  header: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'flex-start' },
  title: { flex: 1, gap: 2 },
  close: {
    width: 44,
    height: 44,
    borderWidth: 1,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { fontFamily: Fonts.bold, fontSize: 16 },
  list: { gap: Spacing.sm, paddingTop: Spacing.md },
});
