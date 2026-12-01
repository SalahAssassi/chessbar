import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';

import {
  MyPlayerCard,
  MyStats,
  MyTournaments,
  PLAYER_QUERIES,
  Section,
  SubscriptionCard,
  TicketsCard,
} from '@/components/player-space';
import { AppText, Button, Card, ErrorState, LoadingState, Screen } from '@/components/ui';
import { useUnread } from '@/hooks/use-unread';
import { errorMessage } from '@/lib/api';
import { ME_KEY, useAuth, useMe } from '@/lib/auth';
import { canOrganize } from '@/lib/organizer';
import { ROLE_LABELS } from '@/lib/types';

/** Espace joueur : carte joueur, tickets, abonnement, tournois, Elo et statistiques. */
export default function PlayerSpaceScreen() {
  const client = useQueryClient();
  const { status, sessionExpired, logout } = useAuth();
  const me = useMe();
  const [refreshing, setRefreshing] = useState(false);
  const unread = useUnread();

  async function refresh() {
    setRefreshing(true);
    await Promise.all(
      [ME_KEY, ['unread'], ...PLAYER_QUERIES].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    );
    setRefreshing(false);
  }

  if (status === 'signedOut') {
    return (
      <Screen>
        <AppText variant="title">Mon espace</AppText>
        <Card>
          {sessionExpired ? (
            <AppText variant="error" accessibilityRole="alert">
              Ta session a expiré. Reconnecte-toi pour continuer.
            </AppText>
          ) : null}
          <AppText variant="muted">
            Connecte-toi pour retrouver tes tournois, tes tickets et ton classement.
          </AppText>
          <Button label="Me connecter" onPress={() => router.push('/connexion')} />
          <Button
            label="Créer un compte"
            variant="outline"
            onPress={() => router.push('/inscription')}
          />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <AppText variant="title">Mon espace</AppText>
      {me.isPending ? (
        <LoadingState label="Chargement du profil" />
      ) : me.error ? (
        <ErrorState
          message={errorMessage(me.error, 'Profil indisponible.')}
          error={me.error}
          onRetry={() => me.refetch()}
        />
      ) : (
        <>
          <AppText variant="muted">
            {me.data.first_name} {me.data.last_name} · {ROLE_LABELS[me.data.role]}
            {me.data.city ? ` · ${me.data.city}` : ''}
          </AppText>
          <MyPlayerCard />
          {canOrganize(me.data.role) ? (
            <Button
              label="Organisation : mes tournois et résultats"
              onPress={() => router.push('/organisation')}
            />
          ) : null}
          <Button
            label={
              unread ? `Notifications (${unread} non lue${unread > 1 ? 's' : ''})` : 'Notifications'
            }
            variant="outline"
            onPress={() => router.push('/notifications')}
          />
          <Button
            label="Parrainage et badges"
            variant="outline"
            onPress={() => router.push('/fidelite')}
          />
          <TicketsCard />
          <SubscriptionCard />
          <Section title="Mes tournois">
            <MyTournaments />
          </Section>
          <Section title="Mon classement">
            <MyStats publicId={me.data.public_id} />
            <Button
              label="Voir le classement complet"
              variant="outline"
              onPress={() => router.push('/classements')}
            />
          </Section>
          <Section title="Mon compte">
            <AppText variant="muted">{me.data.email}</AppText>
            <Button
              label="Mon profil et mes données"
              variant="outline"
              onPress={() => router.push('/profil')}
            />
            <Button label="Me déconnecter" variant="outline" onPress={() => logout()} />
          </Section>
        </>
      )}
    </Screen>
  );
}
