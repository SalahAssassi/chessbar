import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Booking } from '@/components/booking';
import { LiveResults } from '@/components/live-results';
import { SpotsBadge } from '@/components/tournament-card';
import { AppText, ErrorState, LoadingState } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import type { Tournament } from '@/lib/types';

const FORMAT_LABELS: Record<Tournament['format'], string> = {
  auto: 'Toutes rondes ou système suisse selon le nombre de joueurs',
  round_robin: 'Toutes rondes',
  swiss: 'Système suisse',
};

/** Fiche tournoi : infos, réservation, puis classement et rondes en direct. */
export default function TournamentScreen() {
  const t = useTheme();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const query = useQuery({
    queryKey: ['tournament', slug],
    queryFn: () => api<Tournament>(`tournaments/${slug}`, { auth: false }),
  });
  const tournament = query.data;

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: t.background }}>
      <Stack.Screen options={{ title: tournament?.title ?? 'Tournoi' }} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching}
            onRefresh={() => void query.refetch()}
            tintColor={t.accent}
          />
        }
      >
        {query.isPending ? (
          <LoadingState label="Chargement du tournoi" />
        ) : query.error || !tournament ? (
          <ErrorState
            message={errorMessage(query.error, 'Tournoi introuvable.')}
            error={query.error}
            onRetry={() => query.refetch()}
          />
        ) : (
          <>
            <View style={styles.header}>
              {tournament.final ? (
                <Pressable
                  accessibilityRole="link"
                  accessibilityHint="Ouvre la liste des joueurs qualifiés"
                  onPress={() =>
                    router.push({
                      pathname: '/championnats/[id]',
                      params: { id: String(tournament.final?.id) },
                    })
                  }
                >
                  <AppText variant="label" style={{ color: t.accent }}>
                    {tournament.final.kind_label} · {tournament.final.city} · Voir les qualifiés
                  </AppText>
                </Pressable>
              ) : null}
              <AppText variant="title">{tournament.title}</AppText>
              <SpotsBadge tournament={tournament} />
            </View>
            <View style={styles.facts}>
              <AppText>{formatDateTime(tournament.starts_at)}</AppText>
              <AppText>
                {tournament.venue.name}
                {tournament.venue.address ? `, ${tournament.venue.address}` : ''},{' '}
                {tournament.venue.city}
              </AppText>
              <AppText variant="muted">Cadence {tournament.time_control}</AppText>
              <AppText variant="muted">{FORMAT_LABELS[tournament.format]}</AppText>
            </View>
            {tournament.description ? <AppText>{tournament.description}</AppText> : null}
            <Booking tournament={tournament} />
            <LiveResults tournament={tournament} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.md, gap: Spacing.lg, paddingBottom: Spacing.xl },
  header: { gap: Spacing.sm, alignItems: 'flex-start' },
  facts: { gap: Spacing.xs },
});
