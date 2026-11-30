import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { PlayfairDisplay_700Bold } from '@expo-google-fonts/playfair-display/700Bold';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { AuthProvider, useAuth } from '@/lib/auth';

SplashScreen.preventAutoHideAsync();

// Retour de l'app au premier plan : les données en erreur ou périmées sont redemandées
if (Platform.OS !== 'web') {
  focusManager.setEventListener((setFocused) => {
    const subscription = AppState.addEventListener('change', (state) =>
      setFocused(state === 'active'),
    );
    return () => subscription.remove();
  });
}

export default function RootLayout() {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 30_000 } } }),
  );
  const [fontsLoaded, fontError] = useFonts({
    PlayfairDisplay_700Bold,
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
  });
  if (!fontsLoaded && !fontError) return null;

  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <Navigation />
      </AuthProvider>
    </QueryClientProvider>
  );
}

function Navigation() {
  const t = useTheme();
  const { status } = useAuth();

  useEffect(() => {
    if (status !== 'loading') SplashScreen.hideAsync();
  }, [status]);
  if (status === 'loading') return null;

  const base = t.scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: t.accent,
      background: t.background,
      card: t.surface,
      text: t.text,
      border: t.border,
    },
  };

  return (
    <ThemeProvider value={navTheme}>
      <StatusBar style={t.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerTintColor: Colors[t.scheme].text,
          headerTitleStyle: { fontFamily: Fonts.heading },
          headerStyle: { backgroundColor: t.background },
          headerShadowVisible: false,
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="tournois/[slug]"
          options={{ title: 'Tournoi', headerBackTitle: 'Retour' }}
        />
        <Stack.Screen
          name="academie/[slug]"
          options={{ title: 'Cours', headerBackTitle: 'Retour' }}
        />
        <Stack.Screen
          name="academie/lecon/[id]"
          options={{ title: 'Leçon', headerBackTitle: 'Retour' }}
        />
        <Stack.Screen
          name="fidelite"
          options={{ title: 'Parrainage et badges', headerBackTitle: 'Retour' }}
        />
        <Stack.Screen
          name="offres"
          options={{ title: 'Packs et abonnements', headerBackTitle: 'Retour' }}
        />
        {/* Connexion et inscription : seulement si personne n'est connecté */}
        <Stack.Protected guard={status === 'signedOut'}>
          <Stack.Screen name="connexion" options={{ title: 'Connexion', presentation: 'modal' }} />
          <Stack.Screen
            name="inscription"
            options={{ title: 'Créer un compte', presentation: 'modal' }}
          />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}
