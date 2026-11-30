import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Alert, Pressable, StyleSheet, Switch, View } from 'react-native';

import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
} from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage, type Paginated } from '@/lib/api';
import { ME_KEY, useMe } from '@/lib/auth';
import { SITE_URL } from '@/lib/config';
import { formatDate } from '@/lib/format';
import { destinationFor, type InboxItem } from '@/lib/notifications';

function open(item: InboxItem) {
  const destination = destinationFor(item.url);
  if (!destination) return;
  if ('web' in destination) {
    const url = /^https?:/.test(destination.web)
      ? destination.web
      : `${SITE_URL}/${destination.web}`;
    WebBrowser.openBrowserAsync(url);
  } else {
    router.push(destination);
  }
}

/** Réglage des emails d'actualités (les emails liés à tes tournois restent envoyés). */
function EmailPreference() {
  const t = useTheme();
  const client = useQueryClient();
  const me = useMe();
  const save = useMutation({
    mutationFn: (value: boolean) =>
      api('accounts/me', { method: 'PATCH', json: { marketing_opt_in: value } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ME_KEY }),
    onError: (e) => Alert.alert('Réglage non enregistré', errorMessage(e)),
  });
  if (!me.data) return null;
  const value = save.isPending ? Boolean(save.variables) : me.data.marketing_opt_in;
  return (
    <Card style={styles.preference}>
      <View style={styles.grow}>
        <AppText variant="label">Actualités et promotions par email</AppText>
        <AppText variant="muted">
          Les emails liés à tes tournois (inscription, rappel) restent envoyés.
        </AppText>
      </View>
      <Switch
        accessibilityLabel="Recevoir les actualités et promotions par email"
        value={value}
        onValueChange={(next) => save.mutate(next)}
        trackColor={{ true: t.accent, false: t.border }}
        disabled={save.isPending}
      />
    </Card>
  );
}

/** Boîte de réception : les mêmes notifications que sur le site (sans notifications push). */
export default function NotificationsScreen() {
  const t = useTheme();
  const client = useQueryClient();
  const inbox = useQuery({
    queryKey: ['inbox'],
    queryFn: () => api<Paginated<InboxItem>>('notifications/inbox'),
  });
  const refresh = () => {
    client.invalidateQueries({ queryKey: ['inbox'] });
    client.invalidateQueries({ queryKey: ['unread'] });
  };
  const readAll = useMutation({
    mutationFn: () => api('notifications/inbox/read-all', { method: 'POST' }),
    onSuccess: refresh,
    onError: (e) => Alert.alert('Action impossible', errorMessage(e)),
  });
  const read = useMutation({
    mutationFn: (id: number) => api(`notifications/inbox/${id}/read`, { method: 'POST' }),
    onSuccess: refresh,
  });
  const unread = inbox.data?.results.some((n) => !n.is_read) ?? false;

  return (
    <Screen onRefresh={refresh} refreshing={inbox.isRefetching}>
      <EmailPreference />
      {unread ? (
        <Button
          label="Tout marquer comme lu"
          variant="outline"
          loading={readAll.isPending}
          onPress={() => readAll.mutate()}
        />
      ) : null}
      {inbox.isPending ? (
        <LoadingState label="Chargement des notifications" />
      ) : inbox.error ? (
        <ErrorState
          message={errorMessage(inbox.error)}
          error={inbox.error}
          onRetry={() => inbox.refetch()}
        />
      ) : !inbox.data.results.length ? (
        <EmptyState
          title="Aucune notification"
          description="Tes inscriptions, rappels de tournoi et actualités apparaîtront ici."
        />
      ) : (
        <Card style={styles.list}>
          {inbox.data.results.map((n) => {
            const linked = destinationFor(n.url) !== null;
            return (
              <Pressable
                key={n.id}
                accessibilityRole={linked ? 'link' : 'button'}
                accessibilityLabel={`${n.is_read ? '' : 'Non lue : '}${n.title}. ${n.body}. ${formatDate(n.created_at)}`}
                accessibilityHint={linked ? 'Ouvre et marque comme lue' : 'Marque comme lue'}
                onPress={() => {
                  if (!n.is_read) read.mutate(n.id);
                  open(n);
                }}
                style={({ pressed }) => [
                  styles.item,
                  {
                    borderColor: t.border,
                    backgroundColor: n.is_read ? 'transparent' : `${t.accent}14`,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <View style={styles.titleRow}>
                  {!n.is_read ? <View style={[styles.dot, { backgroundColor: t.accent }]} /> : null}
                  <AppText
                    variant="label"
                    style={[styles.grow, { color: n.is_read ? t.text : t.accent }]}
                  >
                    {n.title}
                  </AppText>
                  <AppText variant="muted">{formatDate(n.created_at)}</AppText>
                </View>
                <AppText variant="muted">{n.body}</AppText>
              </Pressable>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  preference: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  grow: { flex: 1 },
  list: { padding: 0, gap: 0, overflow: 'hidden' },
  item: {
    padding: Spacing.md,
    gap: Spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
    minHeight: 64,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  dot: { width: 8, height: 8, borderRadius: Radius.md },
});
