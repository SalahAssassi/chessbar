/** Éléments partagés de l'espace organisateur. */

import { StyleSheet, Text, View } from 'react-native';

import { AppText, Card, Screen } from '@/components/ui';
import { Fonts, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { STATUS_LABELS } from '@/lib/organizer';
import type { TournamentStatus } from '@/lib/types';

export function StatusBadge({ status }: { status: TournamentStatus }) {
  const t = useTheme();
  const live = status === 'ongoing';
  return (
    <View
      style={[
        styles.badge,
        {
          borderColor: live ? t.accent : t.border,
          backgroundColor: live ? t.accent : 'transparent',
        },
      ]}
    >
      <Text style={[styles.badgeText, { color: live ? t.onAccent : t.text }]}>
        {STATUS_LABELS[status]}
      </Text>
    </View>
  );
}

/** Écran affiché à un compte qui n'a pas le rôle d'organisateur. */
export function NotOrganizer() {
  return (
    <Screen>
      <Card>
        <AppText variant="heading">Espace réservé aux organisateurs</AppText>
        <AppText variant="muted">
          Pour organiser des tournois, fais une demande depuis la page « Devenir organisateur » du
          site ChessBar.
        </AppText>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: Radius.lg,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
  },
  badgeText: { fontFamily: Fonts.medium, fontSize: 13 },
});
