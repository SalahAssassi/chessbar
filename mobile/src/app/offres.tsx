import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';

import { AppText, Button, Card, ErrorState, LoadingState, Screen } from '@/components/ui';
import { Fonts, Palette, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { api, errorMessage } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { openCheckout } from '@/lib/checkout';
import { euros } from '@/lib/format';
import type { Plan, TicketPack } from '@/lib/types';

/** Après le paiement, le solde est redemandé quelques instants (confirmation par webhook). */
const WAIT_MS = 60_000;

function BuyButton({
  path,
  label,
  featured = false,
  signedIn,
  pending,
  busy,
  onBuy,
}: {
  path: string;
  label: string;
  featured?: boolean;
  signedIn: boolean;
  pending: boolean;
  busy: boolean;
  onBuy: (path: string) => void;
}) {
  const variant = featured ? 'primary' : 'outline';
  if (!signedIn) {
    return (
      <Button
        label="Me connecter pour acheter"
        variant={variant}
        onPress={() => router.push('/connexion')}
      />
    );
  }
  return (
    <Button
      label={label}
      variant={variant}
      loading={pending}
      disabled={busy}
      onPress={() => onBuy(path)}
    />
  );
}

/** Packs de tickets et abonnements (comme la page Tarifs du site), paiement par Stripe. */
export default function OffersScreen() {
  const t = useTheme();
  const client = useQueryClient();
  const { status } = useAuth();
  const [paidAt, setPaidAt] = useState<number | null>(null);
  const waiting = () => (paidAt !== null && Date.now() - paidAt < WAIT_MS ? 3_000 : false);

  const plans = useQuery({
    queryKey: ['plans'],
    queryFn: () => api<Plan[]>('ticketing/plans', { auth: false }),
  });
  const packs = useQuery({
    queryKey: ['packs'],
    queryFn: () => api<TicketPack[]>('ticketing/packs', { auth: false }),
  });
  // Rafraîchis pendant l'attente : l'espace joueur affichera le nouveau solde
  useQuery({
    queryKey: ['wallet'],
    enabled: paidAt !== null,
    queryFn: () => api('ticketing/wallet'),
    refetchInterval: waiting,
  });
  useQuery({
    queryKey: ['subscription'],
    enabled: paidAt !== null,
    queryFn: () => api('ticketing/subscription'),
    refetchInterval: waiting,
  });

  const buy = useMutation({
    mutationFn: (path: string) => openCheckout(path),
    onSuccess: () => {
      setPaidAt(Date.now());
      client.invalidateQueries({ queryKey: ['wallet'] });
      client.invalidateQueries({ queryKey: ['subscription'] });
    },
    onError: (e) => Alert.alert('Paiement indisponible', errorMessage(e)),
  });
  const pending = buy.isPending ? buy.variables : undefined;
  const buyProps = {
    signedIn: status === 'signedIn',
    busy: buy.isPending,
    onBuy: (path: string) => buy.mutate(path),
  };

  return (
    <Screen>
      <AppText variant="muted">
        Joue au ticket, en pack ou avec un abonnement : paiement sécurisé par Stripe, dans le
        navigateur.
      </AppText>
      {paidAt !== null ? (
        <AppText variant="label" style={{ color: t.success }} accessibilityLiveRegion="polite">
          Merci ! Ton achat est en cours de validation ; ton solde se met à jour dans quelques
          instants.
        </AppText>
      ) : null}

      <AppText variant="heading">Abonnements</AppText>
      {plans.isPending ? (
        <LoadingState label="Chargement des abonnements" />
      ) : plans.error ? (
        <ErrorState
          message={errorMessage(plans.error)}
          error={plans.error}
          onRetry={() => plans.refetch()}
        />
      ) : (
        plans.data.map((plan, i) => {
          const featured = i === plans.data.length - 1;
          return (
            <Card key={plan.id} style={featured ? styles.featured : undefined}>
              <AppText variant="heading">{plan.name}</AppText>
              <AppText variant="muted">
                {plan.months > 1
                  ? `${euros(plan.price_cents)} tous les ${plan.months} mois`
                  : 'Sans engagement, résiliable à tout moment'}
              </AppText>
              <Text style={[styles.price, { color: t.text }]}>
                {euros(plan.monthly_price_cents)}
                <Text style={[styles.per, { color: t.textMuted }]}> / mois</Text>
              </Text>
              {[
                `${plan.tournaments_per_month} tournois inclus chaque mois`,
                'Renouvellement automatique le 1er du mois',
                'Premier mois au prorata',
              ].map((f) => (
                <AppText key={f}>
                  <Text style={{ color: t.success }}>✓ </Text>
                  {f}
                </AppText>
              ))}
              <BuyButton
                {...buyProps}
                path={`ticketing/plans/${plan.id}/checkout`}
                pending={pending === `ticketing/plans/${plan.id}/checkout`}
                label="M'abonner"
                featured={featured}
              />
            </Card>
          );
        })
      )}

      <AppText variant="heading">Packs de tickets</AppText>
      <AppText variant="muted">
        Un ticket = une inscription à un tournoi payant. Le 11e ticket est offert après 10 achetés.
      </AppText>
      {packs.isPending ? (
        <LoadingState label="Chargement des packs" />
      ) : packs.error ? (
        <ErrorState
          message={errorMessage(packs.error)}
          error={packs.error}
          onRetry={() => packs.refetch()}
        />
      ) : (
        <View style={styles.list}>
          {packs.data.map((pack) => (
            <Card key={pack.id}>
              <AppText variant="heading">{pack.tickets} tickets</AppText>
              <AppText variant="muted">Soit {euros(pack.unit_price_cents)} le tournoi</AppText>
              <Text style={[styles.price, { color: t.text }]}>{euros(pack.price_cents)}</Text>
              <BuyButton
                {...buyProps}
                path={`ticketing/packs/${pack.id}/checkout`}
                pending={pending === `ticketing/packs/${pack.id}/checkout`}
                label="Acheter ce pack"
              />
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  featured: { borderColor: Palette.brass, borderWidth: 2 },
  price: { fontFamily: Fonts.heading, fontSize: 34, lineHeight: 42 },
  per: { fontFamily: Fonts.body, fontSize: 15 },
  list: { gap: Spacing.md },
});
