import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import { AppText, Button, Card, ErrorState, LoadingState, Screen } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { useAuth, useMe } from '@/lib/auth';
import { SITE_URL } from '@/lib/config';
import { ROLE_LABELS } from '@/lib/types';

export default function AccountScreen() {
  const { status, sessionExpired, logout } = useAuth();
  const me = useMe();

  if (status === 'signedOut') {
    return (
      <Screen>
        <AppText variant="title">Mon compte</AppText>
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
    <Screen>
      <AppText variant="title">Mon compte</AppText>
      {me.isPending ? (
        <LoadingState label="Chargement du profil" />
      ) : me.error ? (
        <ErrorState
          message={errorMessage(me.error, 'Profil indisponible.')}
          error={me.error}
          onRetry={() => me.refetch()}
        />
      ) : (
        <Card>
          <AppText variant="heading">
            {me.data.first_name} {me.data.last_name}
          </AppText>
          <AppText variant="muted">{me.data.email}</AppText>
          <AppText variant="muted">
            {ROLE_LABELS[me.data.role]}
            {me.data.city ? ` · ${me.data.city}` : ''}
          </AppText>
        </Card>
      )}
      <Button
        label="Gérer mon compte sur le site"
        variant="outline"
        onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/espace/profil`)}
      />
      <Button label="Me déconnecter" variant="outline" onPress={() => logout()} />
    </Screen>
  );
}
