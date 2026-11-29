import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';

import { AppText, Button, Field, Screen } from '@/components/ui';
import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/lib/api';
import { useAuth, type RegisterData } from '@/lib/auth';
import { SITE_URL } from '@/lib/config';

const ROLES = [
  { value: 'player', label: 'Joueur', hint: 'Je veux jouer des tournois et progresser.' },
  { value: 'venue_owner', label: 'Bar partenaire', hint: "J'accueille des tournois dans mon bar." },
] as const;

type Errors = Partial<Record<keyof RegisterData | 'form', string>>;

export default function RegisterScreen() {
  const t = useTheme();
  const { register } = useAuth();
  const [data, setData] = useState<RegisterData>({
    first_name: '',
    last_name: '',
    email: '',
    password: '',
    city: '',
    role: 'player',
    referral_code: '',
    accept_terms: false,
    marketing_opt_in: false,
  });
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof RegisterData>(key: K, value: RegisterData[K]) =>
    setData((d) => ({ ...d, [key]: value }));

  function validate(): Errors {
    const e: Errors = {};
    if (!data.first_name.trim()) e.first_name = 'Indique ton prénom.';
    if (!data.last_name.trim()) e.last_name = 'Indique ton nom.';
    if (!/^\S+@\S+\.\S+$/.test(data.email.trim())) e.email = 'Adresse email invalide.';
    if (data.password.length < 8) e.password = '8 caractères minimum.';
    if (!data.accept_terms) e.accept_terms = 'Tu dois accepter les CGU pour créer un compte.';
    return e;
  }

  async function submit() {
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      await register({ ...data, email: data.email.trim() });
    } catch (e) {
      if (e instanceof ApiError) {
        setErrors({
          first_name: e.field('first_name'),
          last_name: e.field('last_name'),
          email: e.field('email'),
          password: e.field('password'),
          referral_code: e.field('referral_code'),
          form: e.message,
        });
      } else {
        setErrors({ form: 'Inscription impossible.' });
      }
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View accessibilityRole="radiogroup" style={styles.roles}>
        <AppText variant="label">Je suis</AppText>
        {ROLES.map((role) => {
          const selected = data.role === role.value;
          return (
            <Pressable
              key={role.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              onPress={() => set('role', role.value)}
              style={[
                styles.role,
                { borderColor: selected ? t.accent : t.border, backgroundColor: t.surface },
              ]}
            >
              <AppText variant="label">{role.label}</AppText>
              <AppText variant="muted">{role.hint}</AppText>
            </Pressable>
          );
        })}
      </View>
      <Field
        label="Prénom"
        value={data.first_name}
        onChangeText={(v) => set('first_name', v)}
        autoComplete="given-name"
        error={errors.first_name}
      />
      <Field
        label="Nom"
        value={data.last_name}
        onChangeText={(v) => set('last_name', v)}
        autoComplete="family-name"
        error={errors.last_name}
      />
      <Field
        label="Email"
        value={data.email}
        onChangeText={(v) => set('email', v)}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        error={errors.email}
      />
      <Field
        label="Mot de passe"
        value={data.password}
        onChangeText={(v) => set('password', v)}
        secureTextEntry
        autoComplete="new-password"
        error={errors.password}
      />
      <Field
        label="Ville (facultatif)"
        value={data.city}
        onChangeText={(v) => set('city', v)}
        autoComplete="postal-address-locality"
      />
      <Field
        label="Code de parrainage (facultatif)"
        value={data.referral_code}
        onChangeText={(v) => set('referral_code', v.toUpperCase())}
        autoCapitalize="characters"
        error={errors.referral_code}
      />
      <View style={styles.switchRow}>
        <Switch
          accessibilityLabel="J'accepte les conditions générales"
          value={data.accept_terms}
          onValueChange={(v) => set('accept_terms', v)}
          trackColor={{ true: t.accent }}
        />
        <AppText style={styles.flex}>
          J&apos;accepte les{' '}
          <AppText
            variant="link"
            accessibilityRole="link"
            onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/cgu`)}
          >
            conditions générales
          </AppText>
          .
        </AppText>
      </View>
      {errors.accept_terms ? <AppText variant="error">{errors.accept_terms}</AppText> : null}
      <View style={styles.switchRow}>
        <Switch
          accessibilityLabel="Recevoir les actualités et promotions"
          value={data.marketing_opt_in}
          onValueChange={(v) => set('marketing_opt_in', v)}
          trackColor={{ true: t.accent }}
        />
        <AppText style={styles.flex}>Recevoir les actualités et promotions ChessBar</AppText>
      </View>
      {errors.form ? (
        <AppText variant="error" accessibilityLiveRegion="polite">
          {errors.form}
        </AppText>
      ) : null}
      <Button label="Créer mon compte" onPress={submit} loading={busy} />
      <Button
        label="J'ai déjà un compte"
        variant="outline"
        onPress={() => router.replace('/connexion')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  roles: { gap: Spacing.sm },
  role: { borderWidth: 2, borderRadius: Radius.md, padding: Spacing.md, gap: Spacing.xs },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  flex: { flex: 1 },
});
