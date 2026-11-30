import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Share, StyleSheet, Text, View } from 'react-native';

import { MyPlayerCard } from '@/components/player-space';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
} from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage } from '@/lib/api';
import { euros, formatDate, plural } from '@/lib/format';
import { shareMessage } from '@/lib/referral';
import type { PlayerCard, ReferralSummary } from '@/lib/types';

function Referral() {
  const t = useTheme();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const referral = useQuery({
    queryKey: ['referral'],
    queryFn: () => api<ReferralSummary>('loyalty/referral'),
  });

  if (referral.isPending) return <LoadingState label="Chargement du parrainage" />;
  if (referral.error) {
    return (
      <ErrorState
        message={errorMessage(referral.error)}
        error={referral.error}
        onRetry={() => referral.refetch()}
      />
    );
  }
  const r = referral.data;

  async function copy() {
    await Clipboard.setStringAsync(r.code);
    setCopied(true);
    AccessibilityInfo.announceForAccessibility('Code copié');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Card>
      <AppText variant="muted">
        Quand un filleul prend son premier abonnement, tu reçois {euros(r.reward_cents)} de
        réduction sur ta prochaine facture.
      </AppText>
      <View
        accessible
        accessibilityLabel={`Mon code de parrainage : ${r.code.split('').join(' ')}`}
        style={[styles.code, { borderColor: copied ? t.success : t.border }]}
      >
        <Text style={[styles.codeText, { color: t.text }]} selectable>
          {r.code}
        </Text>
      </View>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Button label="Partager" onPress={() => Share.share({ message: shareMessage(r) })} />
        </View>
        <View style={styles.grow}>
          <Button label={copied ? '✓ Copié' : 'Copier le code'} variant="outline" onPress={copy} />
        </View>
      </View>
      <AppText variant="muted">
        {plural(r.referrals, 'filleul')} ·{' '}
        {plural(r.rewarded, 'réduction obtenue', 'réductions obtenues')} (
        {euros(r.total_reward_cents)})
      </AppText>
    </Card>
  );
}

function Badges() {
  const t = useTheme();
  const card = useQuery({
    queryKey: ['player-card'],
    queryFn: () => api<PlayerCard>('loyalty/card'),
  });
  if (card.isPending) return <LoadingState label="Chargement des badges" />;
  if (card.error) {
    return (
      <ErrorState
        message={errorMessage(card.error)}
        error={card.error}
        onRetry={() => card.refetch()}
      />
    );
  }
  if (!card.data.badges.length) {
    return (
      <EmptyState
        title="Pas encore de badge"
        description="Termine 5 tournois ou gagne 100 points d'Elo pour décrocher les premiers."
      />
    );
  }
  return (
    <View style={styles.list}>
      {card.data.badges.map((b) => (
        <Card key={`${b.badge.code}-${b.awarded_at}`} style={styles.badge}>
          <Text style={[styles.medal, { color: t.accent }]} accessibilityElementsHidden>
            🏅
          </Text>
          <View style={styles.grow}>
            <AppText variant="label">{b.badge.name}</AppText>
            <AppText variant="muted">
              {b.badge.description}
              {b.venue ? ` — ${b.venue}` : ''}
            </AppText>
            <AppText variant="muted">Obtenu le {formatDate(b.awarded_at)}</AppText>
          </View>
        </Card>
      ))}
    </View>
  );
}

/** Parrainage (code à partager) et badges obtenus, avec la carte joueur. */
export default function LoyaltyScreen() {
  const client = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  async function refresh() {
    setRefreshing(true);
    await Promise.all([
      client.invalidateQueries({ queryKey: ['referral'] }),
      client.invalidateQueries({ queryKey: ['player-card'] }),
    ]);
    setRefreshing(false);
  }
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <MyPlayerCard />
      <AppText variant="heading">Parrainage</AppText>
      <Referral />
      <AppText variant="heading">Mes badges</AppText>
      <Badges />
    </Screen>
  );
}

const styles = StyleSheet.create({
  code: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderRadius: Radius.md,
    paddingVertical: Spacing.md,
    alignItems: 'center',
  },
  codeText: { fontFamily: Fonts.bold, fontSize: 26, letterSpacing: 4 },
  row: { flexDirection: 'row', gap: Spacing.sm },
  grow: { flex: 1 },
  list: { gap: Spacing.sm },
  badge: { flexDirection: 'row', gap: Spacing.md, alignItems: 'flex-start' },
  medal: { fontSize: 28 },
});
