import { useQuery } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { MyStats } from '@/components/player-space';
import { AppText, EmptyState, Screen } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api } from '@/lib/api';
import { isPublicId } from '@/lib/rankings';
import type { PlayerStats, UserBadge } from '@/lib/types';

function Badges({ publicId }: { publicId: string }) {
  const t = useTheme();
  // Les badges sont un plus : en cas d'erreur, le profil s'affiche sans eux
  const badges = useQuery({
    queryKey: ['player-badges', publicId],
    queryFn: () => api<UserBadge[]>(`loyalty/players/${publicId}/badges`, { auth: false }),
  });
  if (!badges.data?.length) return null;
  return (
    <View accessibilityLabel="Badges" style={styles.badges}>
      {badges.data.map((b) => (
        <View
          key={`${b.badge.code}-${b.awarded_at}`}
          accessible
          accessibilityLabel={`Badge ${b.badge.name}. ${b.badge.description}`}
          style={[styles.badge, { borderColor: t.border, backgroundColor: t.surface }]}
        >
          <AppText variant="label" style={{ color: t.accent }}>
            {b.badge.name}
            {b.venue ? ` · ${b.venue}` : ''}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/** Profil public d'un joueur : Elo, statistiques et badges (comme /joueurs/[id] sur le site). */
export default function PlayerScreen() {
  const t = useTheme();
  const { publicId } = useLocalSearchParams<{ publicId: string }>();
  const valid = isPublicId(publicId);
  // Même clé que les statistiques : le nom s'affiche dès qu'elles sont chargées
  const stats = useQuery({
    queryKey: ['player-stats', publicId],
    queryFn: () => api<PlayerStats>(`ratings/players/${publicId}`),
    enabled: valid,
  });

  if (!valid) {
    return (
      <Screen>
        <EmptyState title="Joueur introuvable" description="Ce lien de profil n'est pas valide." />
      </Screen>
    );
  }
  return (
    <Screen>
      <Stack.Screen options={{ title: stats.data?.name ?? 'Joueur' }} />
      {stats.data ? (
        <View style={styles.header}>
          <AppText variant="label" style={{ color: t.accent }}>
            PROFIL JOUEUR
          </AppText>
          <AppText variant="title">{stats.data.name}</AppText>
        </View>
      ) : null}
      <Badges publicId={publicId} />
      <MyStats publicId={publicId} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: Spacing.xs },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  badge: {
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
  },
});
