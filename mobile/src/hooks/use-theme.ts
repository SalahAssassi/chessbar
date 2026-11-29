import { useColorScheme } from 'react-native';

import { Colors, type ThemeColors } from '@/constants/theme';

/** Couleurs du thème courant : sombre par défaut, clair si le téléphone est en clair. */
export function useTheme(): ThemeColors & { scheme: 'dark' | 'light' } {
  const scheme = useColorScheme() === 'light' ? 'light' : 'dark';
  return { ...Colors[scheme], scheme };
}
