import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useDeferredValue, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  AppText,
  Button,
  Chips,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Screen,
} from '@/components/ui';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage, type Paginated } from '@/lib/api';
import { plural } from '@/lib/format';
import { leaderboardQuery, seasonOptions, type SeasonChoice } from '@/lib/rankings';
import type { LeaderboardRow, Season } from '@/lib/types';

function Row({ row }: { row: LeaderboardRow }) {
  const t = useTheme();
  const podium = row.rank <= 3;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${row.rank}e, ${row.name}, Elo ${row.rating}, ${plural(row.games, 'partie')}`}
      accessibilityHint="Ouvre son profil"
      onPress={() =>
        router.push({ pathname: '/joueurs/[publicId]', params: { publicId: row.public_id } })
      }
      style={({ pressed }) => [
        styles.row,
        { borderColor: t.border, backgroundColor: t.surface, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Text style={[styles.rank, { color: podium ? t.accent : t.textMuted }]}>{row.rank}</Text>
      <View style={styles.grow}>
        <AppText variant="label">{row.name}</AppText>
        <AppText variant="muted">{plural(row.games, 'partie')}</AppText>
      </View>
      <Text style={[styles.rating, { color: t.text }]}>{row.rating}</Text>
    </Pressable>
  );
}

/** Classement Elo : saison en cours, général ou saison passée, filtrable par ville. */
export default function RankingsScreen() {
  const t = useTheme();
  const [season, setSeason] = useState<SeasonChoice>('current');
  const [city, setCity] = useState('');
  const deferredCity = useDeferredValue(city);
  const seasons = useQuery({
    queryKey: ['seasons'],
    queryFn: () => api<Season[]>('ratings/seasons', { auth: false }),
  });
  const board = useInfiniteQuery({
    queryKey: ['leaderboard', season, deferredCity.trim().toLowerCase()],
    queryFn: ({ pageParam }) =>
      api<Paginated<LeaderboardRow>>(leaderboardQuery(season, deferredCity, pageParam), {
        auth: false,
      }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
    placeholderData: (previous) => previous,
  });
  const rows = useMemo(() => board.data?.pages.flatMap((p) => p.results) ?? [], [board.data]);

  const header = (
    <View style={styles.header}>
      <AppText variant="muted">
        Elo interne mis à jour à chaque partie. Saisons : janvier–juin et juillet–décembre.
      </AppText>
      <Button
        label="Championnats et Tournoi des Légendes"
        variant="outline"
        onPress={() => router.push('/championnats')}
      />
      <Chips
        label="Saison"
        options={seasonOptions(seasons.data)}
        value={season}
        onChange={setSeason}
      />
      <Field
        label="Ville"
        placeholder="Toutes les villes"
        value={city}
        onChangeText={setCity}
        autoCorrect={false}
        returnKeyType="search"
      />
    </View>
  );

  return (
    <Screen scroll={false}>
      <FlatList
        data={rows}
        keyExtractor={(row) => row.public_id}
        ListHeaderComponent={header}
        renderItem={({ item }) => <Row row={item} />}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          board.isPending ? (
            <LoadingState label="Chargement du classement" />
          ) : board.error ? (
            <ErrorState
              message={errorMessage(board.error, 'Impossible de charger le classement.')}
              error={board.error}
              onRetry={() => board.refetch()}
            />
          ) : (
            <EmptyState
              title="Personne au classement"
              description="Aucune partie classée sur ce périmètre pour l'instant."
            />
          )
        }
        ListFooterComponent={
          board.isFetchingNextPage ? <ActivityIndicator color={t.accent} /> : undefined
        }
        onEndReached={() => {
          if (board.hasNextPage && !board.isFetchingNextPage) board.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={board.isRefetching && !board.isFetchingNextPage}
            onRefresh={() => void board.refetch()}
            tintColor={t.accent}
          />
        }
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: Spacing.md, paddingBottom: Spacing.md },
  list: { paddingBottom: Spacing.xl },
  separator: { height: Spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 56,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderWidth: 1,
    borderRadius: 12,
  },
  rank: { width: 32, fontFamily: Fonts.heading, fontSize: 20, textAlign: 'center' },
  rating: { fontFamily: Fonts.bold, fontSize: 18, fontVariant: ['tabular-nums'] },
  grow: { flex: 1 },
});
