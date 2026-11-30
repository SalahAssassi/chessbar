import { useNetworkState } from 'expo-network';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui';
import { Palette, Spacing } from '@/constants/theme';

/**
 * Bandeau hors ligne : les écrans gardent les dernières données chargées et se mettent à
 * jour seuls au retour du réseau (TanStack Query suit l'état du réseau, voir _layout.tsx).
 */
export function OfflineBanner() {
  const network = useNetworkState();
  const insets = useSafeAreaInsets();
  if (network.isConnected !== false) return null;
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[styles.banner, { paddingTop: insets.top + Spacing.xs }]}
    >
      <AppText variant="label" style={styles.text}>
        Hors ligne : les dernières informations chargées restent affichées.
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    backgroundColor: Palette.walnut,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.xs,
  },
  text: { color: Palette.ivory, textAlign: 'center' },
});
