import { useQuery } from '@tanstack/react-query';
import { StyleSheet, Text, View } from 'react-native';

import { AppText, Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage } from '@/lib/api';
import { formatPoints } from '@/lib/format';
import { RESULT_LABELS } from '@/lib/tournaments';
import type { Round, StandingRow, Tournament } from '@/lib/types';

const LIVE_INTERVAL = 15_000;

/** Classement et rondes, rafraîchis toutes les 15 s pendant le tournoi (comme sur le site). */
export function LiveResults({ tournament }: { tournament: Tournament }) {
  const t = useTheme();
  const live = tournament.status === 'ongoing';
  const started = live || tournament.status === 'finished';
  const interval = live ? LIVE_INTERVAL : false;
  const base = `tournaments/${tournament.slug}`;
  const standings = useQuery({
    queryKey: ['standings', tournament.slug],
    enabled: started,
    queryFn: () => api<StandingRow[]>(`${base}/standings`, { auth: false }),
    refetchInterval: interval,
  });
  const rounds = useQuery({
    queryKey: ['rounds', tournament.slug],
    enabled: started,
    queryFn: () => api<Round[]>(`${base}/rounds`, { auth: false }),
    refetchInterval: interval,
  });

  if (!started) {
    return (
      <EmptyState
        title="Le tournoi n'a pas encore commencé"
        description="Les appariements et le classement s'afficheront ici en direct."
      />
    );
  }

  return (
    <View style={styles.stack}>
      {live ? (
        <AppText variant="label" style={{ color: t.success }} accessibilityLiveRegion="polite">
          ● En direct — mise à jour automatique
        </AppText>
      ) : null}

      <AppText variant="heading">Classement</AppText>
      {standings.isPending ? (
        <LoadingState label="Chargement du classement" />
      ) : standings.error ? (
        <ErrorState
          message={errorMessage(standings.error)}
          error={standings.error}
          onRetry={() => standings.refetch()}
        />
      ) : (
        <Card style={styles.table}>
          <View style={[styles.row, styles.head, { borderColor: t.border }]}>
            <Text style={[styles.rank, styles.headText, { color: t.textMuted }]}>#</Text>
            <Text style={[styles.name, styles.headText, { color: t.textMuted }]}>Joueur</Text>
            <Text style={[styles.num, styles.headText, { color: t.textMuted }]}>Pts</Text>
            <Text
              style={[styles.num, styles.headText, { color: t.textMuted }]}
              accessibilityLabel="Buchholz"
            >
              Buch.
            </Text>
          </View>
          {standings.data.map((row) => (
            <View
              key={row.player_id}
              accessible
              accessibilityLabel={`${row.rank}e, ${row.name}, ${formatPoints(row.points)} points, Buchholz ${formatPoints(row.buchholz)}, ${row.wins} victoires`}
              style={[styles.row, { borderColor: t.border }]}
            >
              <Text style={[styles.rank, styles.cell, { color: t.text }]}>{row.rank}</Text>
              <Text style={[styles.name, styles.cell, { color: t.text }]} numberOfLines={1}>
                {row.name}
              </Text>
              <Text style={[styles.num, styles.cell, styles.bold, { color: t.text }]}>
                {formatPoints(row.points)}
              </Text>
              <Text style={[styles.num, styles.cell, { color: t.textMuted }]}>
                {formatPoints(row.buchholz)}
              </Text>
            </View>
          ))}
        </Card>
      )}

      <AppText variant="heading">Rondes</AppText>
      {rounds.isPending ? (
        <LoadingState label="Chargement des rondes" />
      ) : rounds.error ? (
        <ErrorState
          message={errorMessage(rounds.error)}
          error={rounds.error}
          onRetry={() => rounds.refetch()}
        />
      ) : !rounds.data.length ? (
        <EmptyState title="Aucune ronde pour le moment" />
      ) : (
        [...rounds.data].reverse().map((round) => (
          <Card key={round.number} style={styles.table}>
            <AppText variant="label" style={styles.roundTitle}>
              Ronde {round.number}
              {round.is_complete ? '' : ' — en cours'}
            </AppText>
            {round.games.map((game) => (
              <View
                key={game.id}
                accessible
                accessibilityLabel={`Table ${game.board} : ${game.white_name} contre ${game.black_name ?? 'personne'}, ${RESULT_LABELS[game.result]}`}
                style={[styles.row, { borderColor: t.border }]}
              >
                <Text style={[styles.rank, styles.cell, { color: t.textMuted }]}>
                  T{game.board}
                </Text>
                <Text style={[styles.name, styles.cell, { color: t.text }]} numberOfLines={1}>
                  {game.white_name}
                </Text>
                <Text style={[styles.result, { color: t.text, borderColor: t.border }]}>
                  {RESULT_LABELS[game.result]}
                </Text>
                <Text
                  style={[styles.name, styles.cell, styles.right, { color: t.text }]}
                  numberOfLines={1}
                >
                  {game.black_name ?? '—'}
                </Text>
              </View>
            ))}
          </Card>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.md },
  table: { padding: 0, gap: 0, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  head: { borderTopWidth: 0 },
  headText: { fontFamily: Fonts.medium, fontSize: 13 },
  cell: { fontFamily: Fonts.body, fontSize: 15, fontVariant: ['tabular-nums'] },
  bold: { fontFamily: Fonts.bold },
  rank: { width: 32 },
  name: { flex: 1 },
  num: { width: 44, textAlign: 'right' },
  right: { textAlign: 'right' },
  result: {
    fontFamily: Fonts.medium,
    fontSize: 13,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderWidth: 1,
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  roundTitle: { padding: Spacing.md },
});
