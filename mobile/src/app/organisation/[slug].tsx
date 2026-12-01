import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { LiveResults } from '@/components/live-results';
import { NotOrganizer, StatusBadge } from '@/components/organizer';
import { AppText, Button, Card, ErrorState, LoadingState, Screen } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage } from '@/lib/api';
import { useMe } from '@/lib/auth';
import { formatDateTime, plural } from '@/lib/format';
import {
  availableActions,
  canGenerateNextRound,
  canOrganize,
  pendingGames,
  registeredCount,
  RESULT_CHOICES,
  type OrganizerAction,
  type ResultValue,
} from '@/lib/organizer';
import type { Game, Round, Tournament } from '@/lib/types';

const ACTION_DONE: Record<OrganizerAction, string> = {
  publish: 'Tournoi publié : les inscriptions sont ouvertes.',
  start: 'Tournoi lancé ! La première ronde est prête.',
  cancel: 'Tournoi annulé.',
};

/** Rafraîchit tout ce qui dépend du tournoi (gestion, page publique, listes, direct). */
function useRefresh(slug: string) {
  const client = useQueryClient();
  return () =>
    Promise.all(
      [
        ['manage', slug],
        ['tournament', slug],
        ['rounds', slug],
        ['standings', slug],
        ['organized'],
      ].map((queryKey) => client.invalidateQueries({ queryKey })),
    );
}

function GameRow({
  game,
  busy,
  onRecord,
}: {
  game: Game;
  busy: boolean;
  onRecord: (result: ResultValue) => void;
}) {
  const t = useTheme();
  return (
    <View style={[styles.game, { borderColor: t.border }]}>
      <AppText>
        <AppText variant="muted">T{game.board} · </AppText>
        {game.white_name} — {game.black_name ?? 'exempt'}
      </AppText>
      {game.black_name ? (
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={`Résultat table ${game.board}`}
          style={styles.results}
        >
          {RESULT_CHOICES.map((r) => {
            const selected = game.result === r.value;
            return (
              <Pressable
                key={r.value}
                accessibilityRole="radio"
                accessibilityLabel={`${r.label} : ${
                  r.value === '1-0'
                    ? `victoire de ${game.white_name}`
                    : r.value === '0-1'
                      ? `victoire de ${game.black_name}`
                      : 'nulle'
                }`}
                accessibilityState={{ selected, disabled: busy }}
                disabled={busy}
                onPress={() => onRecord(r.value)}
                style={({ pressed }) => [
                  styles.result,
                  {
                    borderColor: selected ? t.accent : t.border,
                    backgroundColor: selected ? t.accent : 'transparent',
                    opacity: busy ? 0.5 : pressed ? 0.7 : 1,
                  },
                ]}
              >
                <Text style={[styles.resultText, { color: selected ? t.onAccent : t.text }]}>
                  {r.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <AppText variant="muted">Exempt : 1 point</AppText>
      )}
    </View>
  );
}

/** Saisie des résultats, ronde la plus récente en premier ; ronde suivante en système suisse. */
function ResultEntry({ tournament }: { tournament: Tournament }) {
  const refresh = useRefresh(tournament.slug);
  const rounds = useQuery({
    queryKey: ['rounds', tournament.slug],
    queryFn: () => api<Round[]>(`tournaments/${tournament.slug}/rounds`),
  });
  const record = useMutation({
    mutationFn: ({ game, result }: { game: number; result: ResultValue }) =>
      api(`tournaments/${tournament.slug}/games/${game}/result`, {
        method: 'POST',
        json: { result },
      }),
    onSuccess: refresh,
    onError: (e) => Alert.alert('Résultat non enregistré', errorMessage(e)),
  });
  const nextRound = useMutation({
    mutationFn: () => api(`tournaments/${tournament.slug}/next-round`, { method: 'POST' }),
    onSuccess: refresh,
    onError: (e) => Alert.alert('Ronde impossible à générer', errorMessage(e)),
  });

  if (rounds.isPending) return <LoadingState label="Chargement des rondes" />;
  if (rounds.error) {
    return (
      <ErrorState
        message={errorMessage(rounds.error)}
        error={rounds.error}
        onRetry={() => rounds.refetch()}
      />
    );
  }
  const latestFirst = [...rounds.data].reverse();
  return (
    <View style={styles.stack}>
      {canGenerateNextRound(tournament, rounds.data) ? (
        <Button
          label={`Générer la ronde ${rounds.data.length + 1}`}
          loading={nextRound.isPending}
          onPress={() => nextRound.mutate()}
        />
      ) : null}
      {latestFirst.map((round) => {
        const pending = pendingGames(round);
        return (
          <Card key={round.number} style={styles.round}>
            <View style={styles.roundHeader}>
              <AppText variant="heading">Ronde {round.number}</AppText>
              <AppText variant="muted">
                {round.is_complete ? 'Terminée ✓' : `${plural(pending, 'partie')} à saisir`}
              </AppText>
            </View>
            {round.games.map((game) => (
              <GameRow
                key={game.id}
                game={game}
                busy={record.isPending}
                onRecord={(result) => record.mutate({ game: game.id, result })}
              />
            ))}
          </Card>
        );
      })}
    </View>
  );
}

/** Gestion d'un tournoi : publier, lancer, annuler, saisir les résultats en direct au bar. */
export default function ManageTournamentScreen() {
  const t = useTheme();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const me = useMe();
  const allowed = canOrganize(me.data?.role);
  const refresh = useRefresh(slug);
  const query = useQuery({
    queryKey: ['manage', slug],
    queryFn: () => api<Tournament>(`tournaments/${slug}`),
    enabled: allowed,
  });
  const act = useMutation({
    mutationFn: (kind: OrganizerAction) => {
      if (kind === 'publish') {
        return api(`tournaments/${slug}`, { method: 'PATCH', json: { status: 'published' } });
      }
      if (kind === 'cancel') return api(`tournaments/${slug}`, { method: 'DELETE' });
      return api(`tournaments/${slug}/start`, { method: 'POST' });
    },
    onSuccess: async (_, kind) => {
      await refresh();
      Alert.alert(ACTION_DONE[kind]);
    },
    onError: (e) => Alert.alert('Action impossible', errorMessage(e)),
  });

  if (me.isPending) {
    return (
      <Screen>
        <LoadingState />
      </Screen>
    );
  }
  if (!allowed) return <NotOrganizer />;
  if (query.isPending) {
    return (
      <Screen>
        <LoadingState label="Chargement du tournoi" />
      </Screen>
    );
  }
  if (query.error) {
    return (
      <Screen>
        <ErrorState
          message={errorMessage(query.error, 'Tournoi introuvable.')}
          error={query.error}
          onRetry={() => query.refetch()}
        />
      </Screen>
    );
  }

  const tournament = query.data;
  const taken = registeredCount(tournament);
  const actions = availableActions(tournament);

  function confirm(kind: OrganizerAction) {
    if (kind === 'publish') {
      act.mutate(kind);
      return;
    }
    const [title, message, label] =
      kind === 'start'
        ? [
            'Lancer le tournoi ?',
            'Les inscriptions seront closes et la première ronde générée.',
            'Lancer',
          ]
        : [
            'Annuler ce tournoi ?',
            'Les inscrits seront prévenus : tickets et quotas d’abonnement rendus, paiements par carte signalés pour remboursement.',
            'Annuler le tournoi',
          ];
    Alert.alert(title, message, [
      { text: 'Retour', style: 'cancel' },
      {
        text: label,
        style: kind === 'cancel' ? 'destructive' : 'default',
        onPress: () => act.mutate(kind),
      },
    ]);
  }

  return (
    <Screen onRefresh={() => void refresh()} refreshing={query.isRefetching}>
      <Stack.Screen options={{ title: tournament.title }} />
      <View style={styles.stack}>
        <AppText variant="title">{tournament.title}</AppText>
        <AppText variant="muted">
          {formatDateTime(tournament.starts_at)} · {tournament.venue.name}, {tournament.venue.city}
        </AppText>
      </View>
      <Card>
        <View style={styles.statusRow}>
          <StatusBadge status={tournament.status} />
          <AppText variant="muted">
            {plural(taken, 'inscrit')} sur {tournament.max_players}
          </AppText>
        </View>
        {tournament.status === 'draft' && !tournament.venue_approved ? (
          <AppText variant="muted">
            En attente de l&apos;accord du bar : tu pourras publier dès qu&apos;il aura accepté.
          </AppText>
        ) : null}
        {actions.includes('publish') ? (
          <Button
            label="Publier (ouvrir les inscriptions)"
            loading={act.isPending && act.variables === 'publish'}
            disabled={act.isPending}
            onPress={() => confirm('publish')}
          />
        ) : null}
        {actions.includes('start') ? (
          <>
            <Button
              label="Lancer le tournoi"
              loading={act.isPending && act.variables === 'start'}
              disabled={act.isPending || taken < 2}
              onPress={() => confirm('start')}
            />
            {taken < 2 ? (
              <AppText variant="muted">Il faut au moins 2 joueurs inscrits pour lancer.</AppText>
            ) : null}
          </>
        ) : null}
        {actions.includes('cancel') ? (
          <Button
            label="Annuler le tournoi"
            variant="danger"
            loading={act.isPending && act.variables === 'cancel'}
            disabled={act.isPending}
            onPress={() => confirm('cancel')}
          />
        ) : null}
        <Button
          label="Voir la page publique"
          variant="outline"
          onPress={() =>
            router.push({ pathname: '/tournois/[slug]', params: { slug: tournament.slug } })
          }
        />
      </Card>
      {tournament.status === 'ongoing' ? (
        <View style={styles.stack}>
          <AppText variant="heading" style={{ color: t.accent }}>
            Saisie des résultats
          </AppText>
          <ResultEntry tournament={tournament} />
        </View>
      ) : null}
      <LiveResults tournament={tournament} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.sm },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  round: { padding: 0, gap: 0, overflow: 'hidden' },
  roundHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
  },
  game: { borderTopWidth: StyleSheet.hairlineWidth, padding: Spacing.md, gap: Spacing.sm },
  results: { flexDirection: 'row', gap: Spacing.sm },
  result: {
    flex: 1,
    minHeight: 48,
    borderWidth: 1,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultText: { fontFamily: Fonts.bold, fontSize: 16 },
});
