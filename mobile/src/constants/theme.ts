/**
 * Charte « échiquier élégant » (AGENTS.md) : encre, ivoire, noyer, laiton.
 * Thème sombre par défaut ; thème clair si le téléphone est réglé en clair.
 */

export const Palette = {
  ink: '#0F1115',
  surface: '#171A21',
  ivory: '#F4EFE6',
  walnut: '#6B4F3A',
  brass: '#C9A227',
  emerald: '#2E7D5B',
  ruby: '#B3261E',
} as const;

export const Colors = {
  dark: {
    background: Palette.ink,
    surface: Palette.surface,
    border: '#2A2F3A',
    text: Palette.ivory,
    textMuted: '#B4AC9F',
    accent: Palette.brass,
    onAccent: Palette.ink,
    link: Palette.brass,
    success: '#5FBF8F',
    danger: '#F08A80',
  },
  light: {
    background: Palette.ivory,
    surface: '#FFFFFF',
    border: '#E2D9C9',
    text: Palette.ink,
    textMuted: '#5C5247',
    accent: Palette.brass,
    onAccent: Palette.ink,
    link: Palette.walnut,
    success: Palette.emerald,
    danger: Palette.ruby,
  },
} as const;

export type ThemeColors = { [K in keyof typeof Colors.dark]: string };

/** Noms des polices chargées dans _layout.tsx (Playfair Display pour les titres, Inter sinon). */
export const Fonts = {
  heading: 'PlayfairDisplay_700Bold',
  body: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  bold: 'Inter_600SemiBold',
} as const;

export const Spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;
export const Radius = { md: 10, lg: 16 } as const;
