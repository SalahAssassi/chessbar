import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
} from '@/components/ui';
import { Fonts, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { finalTitle } from '@/lib/rankings';
import type { PublicPlayer, SeasonFinalDetail } from '@/lib/types';

function openPlayer(player: PublicPlayer) {
  router.push({ pathname: '/joueurs/[publicId]', params: { publicId: player.public_id } });
}

/** Fiche d'une phase finale : date, bar, vainqueur et joueurs qualifiés. */
export default function FinalScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const valid = /^\d+$/.test(id ?? '');
  const query = useQuery({
    queryKey: ['final', id],
    queryFn: () => api<SeasonFinalDetail>(`championships/finals/${id}`, { auth: false }),
    enabled: valid,
  });

  if (!valid) {
    return (
      <Screen>
        <EmptyState title="Phase finale introuvable" />
      </Screen>
    );
  }
  if (query.isPending) {
    return (
      <Screen>
        <LoadingState label="Chargement de la phase finale" />
      </Screen>
    );
  }
  if (query.error) {
    return (
      <Screen>
        <ErrorState
          message={errorMessage(query.error, 'Phase finale introuvable.')}
          error={query.error}
          onRetry={() => query.refetch()}
        />
      </Screen>
    );
  }

  const final = query.data;
  const isCity = final.kind === 'city_championship';
  const { tournament } = final;
  return (
    <Screen onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
      <Stack.Screen options={{ title: finalTitle(final) }} />
      <View style={styles.header}>
        <AppText variant="label" style={{ color: t.accent }}>
          {final.kind_label} · {final.season_name}
        </AppText>
        <AppText variant="title">{finalTitle(final)}</AppText>
        <AppText>{formatDateTime(tournament.starts_at)}</AppText>
        <AppText variant="muted">
          {tournament.venue_name}, {tournament.venue_city}
        </AppText>
        {final.winner ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => final.winner && openPlayer(final.winner)}
          >
            <AppText>
              Vainqueur : <AppText variant="link">{final.winner.name}</AppText>
            </AppText>
          </Pressable>
        ) : null}
      </View>
      <Button
        label={
          tournament.status === 'published' ? 'Voir le tournoi et réserver' : 'Voir le tournoi'
        }
        onPress={() =>
          router.push({ pathname: '/tournois/[slug]', params: { slug: tournament.slug } })
        }
      />
      <AppText variant="heading">Qualifiés</AppText>
      {!final.qualifications.length ? (
        <EmptyState title="Aucun qualifié" />
      ) : (
        <Card style={styles.table}>
          {final.qualifications.map((q) => {
            const detail = isCity
              ? null
              : q.venue_name
                ? `${q.reason_label} · ${q.venue_name}`
                : q.reason_label;
            return (
              <Pressable
                key={q.player.public_id}
                accessibilityRole="link"
                accessibilityLabel={`${isCity && q.rank ? `${q.rank}e, ` : ''}${q.player.name}, Elo ${q.rating}${detail ? `, ${detail}` : ''}`}
                onPress={() => openPlayer(q.player)}
                style={({ pressed }) => [
                  styles.row,
                  { borderColor: t.border, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                {isCity ? (
                  <Text style={[styles.rank, { color: t.textMuted }]}>{q.rank ?? '—'}</Text>
                ) : null}
                <View style={styles.grow}>
                  <AppText variant="label">{q.player.name}</AppText>
                  {detail ? <AppText variant="muted">{detail}</AppText> : null}
                </View>
                <Text style={[styles.rating, { color: t.text }]}>{q.rating}</Text>
              </Pressable>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: Spacing.xs },
  table: { padding: 0, gap: 0, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 52,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rank: { width: 28, fontFamily: Fonts.bold, fontSize: 16, textAlign: 'center' },
  rating: { fontFamily: Fonts.bold, fontSize: 16, fontVariant: ['tabular-nums'] },
  grow: { flex: 1 },
});
