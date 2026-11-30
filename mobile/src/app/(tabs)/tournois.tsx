import { useInfiniteQuery } from '@tanstack/react-query';
import { useDeferredValue, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { TournamentCard } from '@/components/tournament-card';
import { AppText, EmptyState, ErrorState, Field, LoadingState, Screen } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage, type Paginated } from '@/lib/api';
import { groupByDay, PERIODS, type Period, tournamentsQuery } from '@/lib/tournaments';
import type { Tournament } from '@/lib/types';

function PeriodChips({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  const t = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Période" style={styles.chips}>
      {PERIODS.map((p) => {
        const selected = p.value === value;
        return (
          <Pressable
            key={p.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(p.value)}
            style={[
              styles.chip,
              {
                borderColor: selected ? t.accent : t.border,
                backgroundColor: selected ? t.accent : 'transparent',
              },
            ]}
          >
            <Text style={[styles.chipText, { color: selected ? t.onAccent : t.text }]}>
              {p.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TournamentsScreen() {
  const t = useTheme();
  const [city, setCity] = useState('');
  const [days, setDays] = useState<Period>('');
  // La saisie reste fluide : la requête suit la ville avec un léger différé
  const deferredCity = useDeferredValue(city);
  const query = useInfiniteQuery({
    queryKey: ['tournaments', deferredCity.trim().toLowerCase(), days],
    queryFn: ({ pageParam }) =>
      api<Paginated<Tournament>>(tournamentsQuery(deferredCity, days, pageParam), { auth: false }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => (last.next ? pages.length + 1 : undefined),
    placeholderData: (previous) => previous,
  });
  const sections = useMemo(
    () => groupByDay(query.data?.pages.flatMap((p) => p.results) ?? []),
    [query.data],
  );

  const filters = (
    <View style={styles.header}>
      <AppText variant="title">Prochains tournois</AppText>
      <AppText variant="muted">
        Blitz, rapide ou cadence lente : réserve ta place dans un bar près de chez toi.
      </AppText>
      <Field
        label="Ville"
        placeholder="Toutes les villes"
        value={city}
        onChangeText={setCity}
        autoCorrect={false}
        returnKeyType="search"
      />
      <PeriodChips value={days} onChange={setDays} />
    </View>
  );

  return (
    <Screen scroll={false}>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.slug}
        ListHeaderComponent={filters}
        renderSectionHeader={({ section }) => (
          <AppText
            variant="heading"
            style={[styles.day, { backgroundColor: t.background }]}
            accessibilityRole="header"
          >
            {section.title.charAt(0).toUpperCase() + section.title.slice(1)}
          </AppText>
        )}
        renderItem={({ item }) => <TournamentCard tournament={item} />}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        ListEmptyComponent={
          query.isPending ? (
            <LoadingState label="Chargement des tournois" />
          ) : query.error ? (
            <ErrorState
              message={errorMessage(query.error, 'Impossible de charger les tournois.')}
              error={query.error}
              onRetry={() => query.refetch()}
            />
          ) : (
            <EmptyState
              title="Aucun tournoi pour ces critères"
              description="Élargis la période ou essaie une autre ville."
            />
          )
        }
        ListFooterComponent={
          query.isFetchingNextPage ? <ActivityIndicator color={t.accent} /> : undefined
        }
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetchingNextPage) query.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        refreshControl={
          <RefreshControl
            refreshing={query.isRefetching && !query.isFetchingNextPage}
            onRefresh={() => void query.refetch()}
            tintColor={t.accent}
          />
        }
        stickySectionHeadersEnabled
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: Spacing.md, paddingBottom: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    borderWidth: 1,
    borderRadius: 999,
    justifyContent: 'center',
  },
  chipText: { fontFamily: Fonts.medium, fontSize: 15 },
  day: { paddingTop: Spacing.md, paddingBottom: Spacing.sm, borderRadius: Radius.md },
  separator: { height: Spacing.sm },
  list: { paddingBottom: Spacing.xl },
});
