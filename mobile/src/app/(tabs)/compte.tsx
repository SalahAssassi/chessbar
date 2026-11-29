import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import { AppText, Button, Card, ErrorState, LoadingState, Screen } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useAuth, useMe } from '@/lib/auth';
import { SITE_URL } from '@/lib/config';
import { ROLE_LABELS } from '@/lib/types';

export default function AccountScreen() {
  const { status, logout } = useAuth();
  const me = useMe();

  if (status === 'signedOut') {
    return (
      <Screen>
        <AppText variant="title">Mon compte</AppText>
        <Card>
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
          message={me.error instanceof ApiError ? me.error.message : 'Profil indisponible.'}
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
