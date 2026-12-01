import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { NotOrganizer, StatusBadge } from '@/components/organizer';
import { AppText, Button, EmptyState, ErrorState, LoadingState, Screen } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage, type Paginated } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { formatDateTime, priceLabel } from '@/lib/format';
import { canOrganize, registeredCount, STATUS_LABELS } from '@/lib/organizer';
import type { Tournament } from '@/lib/types';

function OrganizedRow({ tournament }: { tournament: Tournament }) {
  const t = useTheme();
  const waiting = tournament.status === 'draft' && !tournament.venue_approved;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${tournament.title}, ${formatDateTime(tournament.starts_at)}, ${STATUS_LABELS[tournament.status]}${waiting ? ', accord du bar en attente' : ''}`}
      onPress={() =>
        router.push({ pathname: '/organisation/[slug]', params: { slug: tournament.slug } })
      }
      style={({ pressed }) => [
        styles.row,
        { borderColor: t.border, backgroundColor: t.surface, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <AppText variant="label">{tournament.title}</AppText>
      <AppText variant="muted">
        {formatDateTime(tournament.starts_at)} · {tournament.venue.name} ·{' '}
        {priceLabel(tournament.ticket_price_cents)}
      </AppText>
      <View style={styles.badges}>
        <StatusBadge status={tournament.status} />
        <AppText variant="muted">
          {registeredCount(tournament)} / {tournament.max_players} inscrits
        </AppText>
      </View>
      {waiting ? <AppText variant="muted">Accord du bar en attente</AppText> : null}
    </Pressable>
  );
}

/** Organisation : mes tournois, création, lancement des rondes et saisie des résultats. */
export default function OrganizerScreen() {
  const me = useMe();
  const allowed = canOrganize(me.data?.role);
  const tournaments = useInfiniteQuery({
    queryKey: ['organized'],
    queryFn: ({ pageParam }) =>
      api<Paginated<Tournament>>(`tournaments/organized?page=${pageParam}`),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
    enabled: allowed,
  });
  const items = tournaments.data?.pages.flatMap((p) => p.results) ?? [];

  if (me.isPending) {
    return (
      <Screen>
        <LoadingState />
      </Screen>
    );
  }
  if (!allowed) return <NotOrganizer />;

  return (
    <Screen
      onRefresh={() => void tournaments.refetch()}
      refreshing={tournaments.isRefetching && !tournaments.isFetchingNextPage}
    >
      <AppText variant="muted">
        Crée tes tournois, lance les rondes et saisis les résultats.
      </AppText>
      <Button label="Nouveau tournoi" onPress={() => router.push('/organisation/nouveau')} />
      <AppText variant="heading">Mes tournois</AppText>
      {tournaments.isPending ? (
        <LoadingState label="Chargement de tes tournois" />
      ) : tournaments.error ? (
        <ErrorState
          message={errorMessage(tournaments.error)}
          error={tournaments.error}
          onRetry={() => tournaments.refetch()}
        />
      ) : !items.length ? (
        <EmptyState
          title="Aucun tournoi"
          description="Crée ton premier tournoi en quelques étapes."
        />
      ) : (
        <View style={styles.list}>
          {items.map((item) => (
            <OrganizedRow key={item.slug} tournament={item} />
          ))}
          {tournaments.hasNextPage ? (
            <Button
              label="Afficher plus"
              variant="outline"
              loading={tournaments.isFetchingNextPage}
              onPress={() => void tournaments.fetchNextPage()}
            />
          ) : null}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: Spacing.sm },
  row: { borderWidth: 1, borderRadius: Radius.lg, padding: Spacing.md, gap: Spacing.xs },
  badges: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
});
