import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { EloChart } from '@/components/elo-chart';
import { PlayerCard } from '@/components/player-card';
import { TournamentCard } from '@/components/tournament-card';
import { AppText, Button, Card, EmptyState, ErrorState, LoadingState } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage, type Paginated } from '@/lib/api';
import { formatDate, plural } from '@/lib/format';
import { freeTicketProgress, pct, splitRegistrations } from '@/lib/player';
import type {
  PlayerCard as PlayerCardData,
  PlayerStats,
  RegistrationWithTournament,
  SubscriptionStatus,
  Summary,
  Wallet,
} from '@/lib/types';

export const PLAYER_QUERIES = [
  ['wallet'],
  ['subscription'],
  ['my-registrations'],
  ['player-stats'],
  ['player-card'],
] as const;

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="heading">{title}</AppText>
      {children}
    </View>
  );
}

function ProgressBar({ value, label }: { value: number; label: string }) {
  const t = useTheme();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }}
      style={[styles.track, { backgroundColor: t.border }]}
    >
      <View style={[styles.fill, { width: `${value * 100}%`, backgroundColor: t.accent }]} />
    </View>
  );
}

export function MyPlayerCard() {
  const card = useQuery({
    queryKey: ['player-card'],
    queryFn: () => api<PlayerCardData>('loyalty/card'),
  });
  if (card.isPending) return <LoadingState label="Chargement de ta carte joueur" />;
  if (card.error) {
    return (
      <ErrorState
        message={errorMessage(card.error)}
        error={card.error}
        onRetry={() => card.refetch()}
      />
    );
  }
  return <PlayerCard card={card.data} />;
}

export function TicketsCard() {
  const t = useTheme();
  const wallet = useQuery({ queryKey: ['wallet'], queryFn: () => api<Wallet>('ticketing/wallet') });
  return (
    <Card>
      <AppText variant="label">Mes tickets</AppText>
      {wallet.isPending ? (
        <LoadingState label="Chargement de tes tickets" />
      ) : wallet.error ? (
        <ErrorState
          message={errorMessage(wallet.error)}
          error={wallet.error}
          onRetry={() => wallet.refetch()}
        />
      ) : (
        <>
          <Text style={[styles.big, { color: t.text }]}>{wallet.data.balance}</Text>
          <AppText variant="muted">
            Encore {plural(wallet.data.tickets_until_free, 'ticket')} à acheter avant le prochain
            ticket offert.
          </AppText>
          <ProgressBar
            value={freeTicketProgress(wallet.data.tickets_until_free)}
            label="Progression vers le ticket offert"
          />
          <Button
            label="Acheter un pack"
            variant="outline"
            onPress={() => router.push('/offres')}
          />
        </>
      )}
    </Card>
  );
}

export function SubscriptionCard() {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['subscription'],
    queryFn: () => api<SubscriptionStatus>('ticketing/subscription'),
  });
  const renewal = useMutation({
    mutationFn: (renew: boolean) =>
      api('ticketing/subscription/renewal', { method: 'POST', json: { renew } }),
    onSuccess: (_, renew) => {
      Alert.alert(renew ? 'Renouvellement réactivé.' : 'Abonnement résilié en fin de période.');
      client.invalidateQueries({ queryKey: ['subscription'] });
    },
    onError: (e) => Alert.alert('Action impossible', errorMessage(e)),
  });
  const sub = query.data?.subscription;

  let body: React.ReactNode;
  if (query.isPending) body = <LoadingState label="Chargement de ton abonnement" />;
  else if (query.error) {
    body = (
      <ErrorState
        message={errorMessage(query.error)}
        error={query.error}
        onRetry={() => query.refetch()}
      />
    );
  } else if (!sub) {
    body = (
      <>
        <AppText variant="muted">4 tournois par mois inclus, dès 13,99 € par mois.</AppText>
        <Button
          label="Découvrir l'abonnement"
          variant="outline"
          onPress={() => router.push('/offres')}
        />
      </>
    );
  } else {
    body = (
      <>
        <AppText variant="label">
          {sub.plan.name}
          {sub.is_gift ? ' (offert)' : ''}
        </AppText>
        <AppText>
          {plural(
            query.data!.remaining_this_month,
            'tournoi inclus restant',
            'tournois inclus restants',
          )}{' '}
          ce mois-ci.
        </AppText>
        {sub.current_period_end ? (
          <AppText variant="muted">
            {sub.renews ? 'Renouvellement le ' : 'Fin le '}
            {formatDate(sub.current_period_end)}
          </AppText>
        ) : null}
        {!sub.is_gift ? (
          <Button
            label={sub.renews ? 'Résilier en fin de période' : 'Reprendre le renouvellement'}
            variant="outline"
            loading={renewal.isPending}
            onPress={() =>
              sub.renews
                ? Alert.alert(
                    'Résilier l’abonnement',
                    'Tu gardes tes tournois inclus jusqu’à la fin de la période en cours.',
                    [
                      { text: 'Annuler', style: 'cancel' },
                      {
                        text: 'Résilier',
                        style: 'destructive',
                        onPress: () => renewal.mutate(false),
                      },
                    ],
                  )
                : renewal.mutate(true)
            }
          />
        ) : null}
      </>
    );
  }
  return (
    <Card>
      <AppText variant="label">Mon abonnement</AppText>
      {body}
    </Card>
  );
}

export function MyTournaments() {
  const t = useTheme();
  const query = useQuery({
    queryKey: ['my-registrations'],
    queryFn: () => api<Paginated<RegistrationWithTournament>>('tournaments/registrations'),
  });
  if (query.isPending) return <LoadingState label="Chargement de tes tournois" />;
  if (query.error) {
    return (
      <ErrorState
        message={errorMessage(query.error)}
        error={query.error}
        onRetry={() => query.refetch()}
      />
    );
  }
  if (!query.data.results.length) {
    return (
      <EmptyState
        title="Aucune inscription pour l'instant"
        description="Trouve un tournoi près de chez toi et réserve ta place."
      />
    );
  }
  // Instant du chargement : « à venir » / « passé » ne bougent pas pendant l'affichage
  const { upcoming, past } = splitRegistrations(query.data.results, query.dataUpdatedAt);
  return (
    <View style={styles.section}>
      <AppText variant="label">À venir</AppText>
      {upcoming.length ? (
        upcoming.map((r) => (
          <View key={r.tournament.slug} style={styles.stack}>
            <TournamentCard tournament={r.tournament} />
            {r.status === 'pending_payment' ? (
              <AppText variant="muted">Paiement en attente de confirmation.</AppText>
            ) : null}
          </View>
        ))
      ) : (
        <AppText variant="muted">Aucun tournoi à venir.</AppText>
      )}
      {past.length ? (
        <>
          <AppText variant="label">Historique</AppText>
          <Card style={styles.table}>
            {past.map((r) => (
              <Pressable
                key={r.tournament.slug}
                accessibilityRole="link"
                onPress={() =>
                  router.push({ pathname: '/tournois/[slug]', params: { slug: r.tournament.slug } })
                }
                style={({ pressed }) => [
                  styles.row,
                  { borderColor: t.border, opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <AppText style={styles.rowTitle} numberOfLines={1}>
                  {r.tournament.title} — {r.tournament.venue.city}
                </AppText>
                <AppText variant="muted">{formatDate(r.tournament.starts_at)}</AppText>
              </Pressable>
            ))}
          </Card>
        </>
      ) : null}
    </View>
  );
}

function SummaryLine({ label, s }: { label: string; s: Summary }) {
  return (
    <View
      accessible
      accessibilityLabel={`${label} : ${s.games} parties, ${s.wins} victoires, ${s.draws} nulles, ${s.losses} défaites, ${pct(s.win_rate)} de victoires`}
      style={styles.summary}
    >
      <AppText style={styles.rowTitle}>{label}</AppText>
      <AppText variant="muted">
        {s.wins} V · {s.draws} N · {s.losses} D
      </AppText>
      <AppText variant="label">{pct(s.win_rate)}</AppText>
    </View>
  );
}

function Tile({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  const t = useTheme();
  return (
    <Card style={styles.tile}>
      <AppText variant="muted">{label}</AppText>
      <Text style={[styles.tileValue, { color: t.text }]}>{value}</Text>
      {hint ? <AppText variant="muted">{hint}</AppText> : null}
    </Card>
  );
}

export function MyStats({ publicId }: { publicId: string }) {
  const query = useQuery({
    queryKey: ['player-stats', publicId],
    queryFn: () => api<PlayerStats>(`ratings/players/${publicId}`),
  });
  if (query.isPending) return <LoadingState label="Chargement de tes statistiques" />;
  if (query.error) {
    return (
      <ErrorState
        message={errorMessage(query.error)}
        error={query.error}
        onRetry={() => query.refetch()}
      />
    );
  }
  const stats = query.data;
  return (
    <View style={styles.section}>
      <View style={styles.tiles}>
        <Tile label="Elo" value={stats.rating} hint={`Meilleur : ${stats.peak_rating}`} />
        <Tile label="Parties classées" value={stats.overall.games} />
        <Tile label="Victoires" value={pct(stats.overall.win_rate)} />
        <Tile label="Tournois joués" value={stats.tournaments} />
      </View>
      <Card>
        <AppText variant="label">Évolution de l&apos;Elo</AppText>
        <EloChart history={stats.history} />
      </Card>
      <Card>
        <AppText variant="label">Résultats</AppText>
        <SummaryLine label="Toutes" s={stats.overall} />
        <SummaryLine label="Avec les blancs" s={stats.as_white} />
        <SummaryLine label="Avec les noirs" s={stats.as_black} />
      </Card>
      <Card>
        <AppText variant="label">Adversaires</AppText>
        <AppText>
          Plus belle victoire :{' '}
          {stats.strongest_win
            ? `${stats.strongest_win.name} (${stats.strongest_win.rating})`
            : 'pas encore de victoire classée'}
        </AppText>
        <AppText>
          Adversaire le plus fréquent :{' '}
          {stats.most_frequent_opponent
            ? `${stats.most_frequent_opponent.name} (${stats.most_frequent_opponent.games} parties)`
            : '—'}
        </AppText>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: Spacing.sm },
  stack: { gap: Spacing.xs },
  big: { fontFamily: Fonts.heading, fontSize: 40, lineHeight: 46 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  table: { padding: 0, gap: 0, overflow: 'hidden' },
  row: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  rowTitle: { flex: 1 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: 36 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  tile: { flexBasis: '47%', flexGrow: 1, borderRadius: Radius.lg },
  tileValue: { fontFamily: Fonts.heading, fontSize: 28, lineHeight: 34 },
});
