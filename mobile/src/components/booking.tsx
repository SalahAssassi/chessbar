import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Alert, StyleSheet, View } from 'react-native';

import { AppText, Button, Card, DevApiHint } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, ApiError, errorMessage, type Paginated } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { plural, priceLabel } from '@/lib/format';
import { isStripeUrl } from '@/lib/stripe';
import { bookingView, METHOD_LABELS } from '@/lib/tournaments';
import type {
  MyQualification,
  MyRegistration,
  SubscriptionStatus,
  Tournament,
  Wallet,
} from '@/lib/types';

type Action = 'free' | 'ticket' | 'subscription' | 'card' | 'unregister';

/** Après le paiement Stripe, on attend la confirmation du webhook (2 min au plus). */
const PAYMENT_POLL_MS = 2_000;
const PAYMENT_WAIT_MS = 120_000;
const PAYMENT_CONFIRMED = 'Paiement reçu : ta place est réservée !';

function say(message: string) {
  AccessibilityInfo.announceForAccessibility(message);
}

export function Booking({ tournament }: { tournament: Tournament }) {
  const t = useTheme();
  const client = useQueryClient();
  const { status } = useAuth();
  const signedIn = status === 'signedIn';
  const base = `tournaments/${tournament.slug}`;
  const restricted = tournament.final !== null;
  const [waitingSince, setWaitingSince] = useState<number | null>(null);
  const [notice, setNotice] = useState<string>();

  const qualification = useQuery({
    queryKey: ['my-qualification', tournament.slug],
    enabled: signedIn && restricted,
    queryFn: async () => {
      const page = await api<Paginated<MyQualification>>(
        `championships/finals/mine?tournament=${encodeURIComponent(tournament.slug)}`,
      );
      return page.results[0] ?? null;
    },
  });
  const offered = qualification.data?.free_entry ?? false;
  const paid = tournament.ticket_price_cents > 0 && !offered;

  const registration = useQuery({
    queryKey: ['my-registration', tournament.slug],
    enabled: signedIn,
    queryFn: async () => {
      try {
        return await api<MyRegistration>(`${base}/my-registration`);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
    refetchInterval: (query) =>
      waitingSince !== null &&
      Date.now() - waitingSince < PAYMENT_WAIT_MS &&
      query.state.data?.status !== 'confirmed'
        ? PAYMENT_POLL_MS
        : false,
  });
  const wallet = useQuery({
    queryKey: ['wallet'],
    enabled: signedIn && paid,
    queryFn: () => api<Wallet>('ticketing/wallet'),
  });
  const subscription = useQuery({
    queryKey: ['subscription'],
    enabled: signedIn && paid,
    queryFn: () => api<SubscriptionStatus>('ticketing/subscription'),
  });

  // Paiement confirmé pendant l'attente (l'interrogation s'arrête d'elle-même, voir plus haut) :
  // le message découle de l'état ; l'effet ne fait que l'annoncer et rafraîchir les places.
  const confirmedNow = waitingSince !== null && registration.data?.status === 'confirmed';
  const shownNotice = confirmedNow ? PAYMENT_CONFIRMED : notice;
  useEffect(() => {
    if (!confirmedNow) return;
    say(PAYMENT_CONFIRMED);
    client.invalidateQueries({ queryKey: ['tournament', tournament.slug] });
  }, [confirmedNow, client, tournament.slug]);

  const refresh = () => {
    client.invalidateQueries({ queryKey: ['my-registration', tournament.slug] });
    client.invalidateQueries({ queryKey: ['wallet'] });
    client.invalidateQueries({ queryKey: ['subscription'] });
    client.invalidateQueries({ queryKey: ['tournament', tournament.slug] }); // places restantes
  };

  const action = useMutation({
    mutationFn: async (kind: Action) => {
      if (kind === 'card') {
        const res = await api<{ checkout_url: string }>(`${base}/checkout`, { method: 'POST' });
        if (!isStripeUrl(res.checkout_url)) throw new ApiError(0, 'Lien de paiement invalide.');
        // Paiement dans le navigateur (Stripe Checkout) ; au retour, on attend la confirmation
        await WebBrowser.openBrowserAsync(res.checkout_url);
        return kind;
      }
      const path = {
        free: 'register',
        ticket: 'register-with-ticket',
        subscription: 'register-with-subscription',
        unregister: 'unregister',
      }[kind];
      await api(`${base}/${path}`, { method: 'POST' });
      return kind;
    },
    onSuccess: (kind) => {
      if (kind === 'card') {
        setWaitingSince(Date.now());
        setNotice('Nous vérifions ton paiement…');
        refresh();
        return;
      }
      const message = kind === 'unregister' ? 'Tu es désinscrit.' : 'Ta place est réservée !';
      setNotice(message);
      say(message);
      refresh();
    },
    onError: (error) => {
      setNotice(undefined);
      Alert.alert('Action impossible', errorMessage(error, 'Action impossible.'));
    },
  });
  const pending = action.isPending ? action.variables : undefined;
  const busy = action.isPending;

  const loading =
    status === 'loading' ||
    (signedIn && registration.isPending) ||
    (signedIn && restricted && qualification.isPending);

  let body: React.ReactNode;
  if (loading) {
    body = <ActivityIndicator color={t.accent} accessibilityLabel="Chargement de ta réservation" />;
  } else if (registration.error || qualification.error) {
    const error = registration.error ?? qualification.error;
    body = (
      <>
        <AppText variant="error">{errorMessage(error)}</AppText>
        <DevApiHint error={error} />
        <Button
          label="Réessayer"
          variant="outline"
          onPress={() => {
            registration.refetch();
            if (restricted) qualification.refetch();
          }}
        />
      </>
    );
  } else {
    const view = bookingView({
      tournament,
      signedIn,
      registration: registration.data,
      qualification: restricted ? qualification.data : undefined,
      tickets: wallet.data?.balance ?? 0,
      subscriptionRemaining: subscription.data?.subscription
        ? subscription.data.remaining_this_month
        : 0,
    });
    switch (view.kind) {
      case 'confirmed':
        body = (
          <>
            <AppText variant="label" style={{ color: t.success }}>
              ✓ Tu es inscrit
            </AppText>
            <AppText variant="muted">Réservé avec {METHOD_LABELS[view.method]}.</AppText>
            {view.canUnregister ? (
              <Button
                label={pending === 'unregister' ? 'Désinscription…' : 'Me désinscrire'}
                variant="outline"
                loading={pending === 'unregister'}
                disabled={busy}
                onPress={() =>
                  Alert.alert(
                    'Me désinscrire',
                    view.method === 'card'
                      ? 'Ta place sera libérée. Le remboursement est étudié par notre équipe. Continuer ?'
                      : 'Confirmer la désinscription ?',
                    [
                      { text: 'Annuler', style: 'cancel' },
                      {
                        text: 'Me désinscrire',
                        style: 'destructive',
                        onPress: () => action.mutate('unregister'),
                      },
                    ],
                  )
                }
              />
            ) : null}
          </>
        );
        break;
      case 'pending_payment':
        body = (
          <>
            <View style={styles.row}>
              <ActivityIndicator color={t.accent} />
              <AppText>Paiement en cours de confirmation…</AppText>
            </View>
            <Button
              label="Reprendre le paiement"
              loading={pending === 'card'}
              disabled={busy}
              onPress={() => action.mutate('card')}
            />
          </>
        );
        break;
      case 'closed':
        body = <AppText variant="muted">{view.message}</AppText>;
        break;
      case 'sign_in':
        body = (
          <Button label="Me connecter pour réserver" onPress={() => router.push('/connexion')} />
        );
        break;
      case 'not_qualified':
        body = (
          <>
            <AppText variant="label">Réservé aux joueurs qualifiés</AppText>
            <AppText variant="muted">
              Tu ne fais pas partie des qualifiés de cette phase finale.
            </AppText>
          </>
        );
        break;
      case 'free':
        body = (
          <>
            {view.offered ? (
              <AppText variant="muted" style={{ color: t.success }}>
                Tenant du titre des Légendes : ton inscription est offerte.
              </AppText>
            ) : null}
            <Button
              label={view.offered ? 'Réserver ma place (offerte)' : 'Réserver ma place (gratuit)'}
              loading={pending === 'free'}
              disabled={busy}
              onPress={() => action.mutate('free')}
            />
          </>
        );
        break;
      case 'paid':
        body = (
          <>
            <Button
              label={`Payer ${priceLabel(view.price)} par carte`}
              loading={pending === 'card'}
              disabled={busy}
              onPress={() => action.mutate('card')}
            />
            {view.tickets > 0 ? (
              <Button
                label={`Utiliser un ticket (${plural(view.tickets, 'restant')})`}
                variant="outline"
                loading={pending === 'ticket'}
                disabled={busy}
                onPress={() => action.mutate('ticket')}
              />
            ) : null}
            {view.subscriptionRemaining > 0 ? (
              <Button
                label={`Inclus dans mon abonnement (${view.subscriptionRemaining} ce mois-ci)`}
                variant="outline"
                loading={pending === 'subscription'}
                disabled={busy}
                onPress={() => action.mutate('subscription')}
              />
            ) : null}
            <AppText variant="muted" style={styles.center}>
              Le paiement par carte s&apos;ouvre dans le navigateur (Stripe).
            </AppText>
          </>
        );
        break;
    }
  }

  return (
    <Card>
      <View style={styles.priceRow}>
        <AppText variant="heading">{priceLabel(tournament.ticket_price_cents)}</AppText>
        {tournament.status === 'published' ? (
          <AppText variant="muted">
            {tournament.spots_left === 0
              ? 'Complet'
              : `${plural(tournament.spots_left, 'place')} sur ${tournament.max_players}`}
          </AppText>
        ) : null}
      </View>
      {shownNotice ? (
        <AppText variant="label" accessibilityLiveRegion="polite" style={{ color: t.success }}>
          {shownNotice}
        </AppText>
      ) : null}
      {body}
    </Card>
  );
}

const styles = StyleSheet.create({
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  center: { textAlign: 'center' },
});
