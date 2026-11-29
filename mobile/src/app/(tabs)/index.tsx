import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText, Button, Card, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAuth, useMe } from '@/lib/auth';

export default function HomeScreen() {
  const { status } = useAuth();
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
          <AppText variant="muted">
            Les tournois, la carte des bars et ton espace joueur arrivent dans les prochaines
            versions de l&apos;application.
          </AppText>
        </Card>
      ) : (
        <Card>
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
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { gap: Spacing.sm, paddingVertical: Spacing.lg },
});
