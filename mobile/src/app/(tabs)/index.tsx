import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText, Button, Card, DevApiHint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { errorMessage } from '@/lib/api';
import { useAuth, useMe } from '@/lib/auth';

export default function HomeScreen() {
  const { status, sessionExpired } = useAuth();
  const me = useMe();
  const name = me.data?.first_name;

  return (
    <Screen>
      <View style={styles.hero}>
        <AppText variant="title">ChessBar</AppText>
        <AppText variant="muted">
          Tournois d&apos;échecs dans les bars partenaires, classement Elo et académie.
        </AppText>
      </View>
      {status === 'signedIn' ? (
        <Card>
          <AppText variant="heading">{name ? `Bonjour ${name} !` : 'Bonjour !'}</AppText>
          {me.error && !name ? (
            // Le prénom reviendra tout seul : le profil est redemandé régulièrement
            <>
              <AppText variant="error">{errorMessage(me.error)}</AppText>
              <DevApiHint error={me.error} />
            </>
          ) : null}
          <AppText variant="muted">
            Réserve ta place dans un bar près de chez toi, suis ton Elo et progresse avec
            l&apos;académie.
          </AppText>
          <Button label="Voir les prochains tournois" onPress={() => router.push('/tournois')} />
          <Button
            label="Trouver un bar près de moi"
            variant="outline"
            onPress={() => router.push('/carte')}
          />
          <Button
            label="Classements et championnats"
            variant="outline"
            onPress={() => router.push('/classements')}
          />
          <Button
            label="Mon espace joueur"
            variant="outline"
            onPress={() => router.push('/compte')}
          />
        </Card>
      ) : (
        <Card>
          {sessionExpired ? (
            <AppText variant="error">Ta session a expiré. Reconnecte-toi pour continuer.</AppText>
          ) : null}
          <AppText variant="heading">Rejoins les joueurs ChessBar</AppText>
          <AppText variant="muted">
            Crée ton compte pour réserver tes tournois et suivre ton classement.
          </AppText>
          <Button label="Créer un compte" onPress={() => router.push('/inscription')} />
          <Button
            label="J'ai déjà un compte"
            variant="outline"
            onPress={() => router.push('/connexion')}
          />
          <Button
            label="Voir les prochains tournois"
            variant="outline"
            onPress={() => router.push('/tournois')}
          />
          <Button
            label="Classements et championnats"
            variant="outline"
            onPress={() => router.push('/classements')}
          />
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { gap: Spacing.sm, paddingVertical: Spacing.lg },
});
