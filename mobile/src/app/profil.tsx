import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Alert, Share, StyleSheet, Switch, View } from 'react-native';

import { Section } from '@/components/player-space';
import {
  AppText,
  Button,
  Card,
  ErrorState,
  Field,
  LoadingState,
  PasswordField,
  Screen,
} from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  checkPasswordChange,
  LEGAL_PAGES,
  profileChanged,
  profileForm,
  profilePayload,
  type PasswordErrors,
  type ProfileForm,
} from '@/lib/account';
import { api, ApiError, errorMessage } from '@/lib/api';
import { ME_KEY, useAuth, useMe } from '@/lib/auth';
import { SITE_URL } from '@/lib/config';
import type { Me } from '@/lib/types';

function Profile({ me }: { me: Me }) {
  const t = useTheme();
  const client = useQueryClient();
  const [form, setForm] = useState<ProfileForm>(() => profileForm(me));
  const save = useMutation({
    mutationFn: (json: Partial<Me>) => api<Me>('accounts/me', { method: 'PATCH', json }),
    onSuccess: (updated, sent) => {
      client.setQueryData(ME_KEY, updated);
      // Le réglage des emails ne doit pas effacer une saisie en cours
      if (sent.marketing_opt_in === undefined) setForm(profileForm(updated));
    },
  });
  const err = save.error instanceof ApiError ? save.error : undefined;
  const set = (key: keyof ProfileForm) => (value: string) => setForm({ ...form, [key]: value });
  const marketingSent = save.variables?.marketing_opt_in !== undefined;
  const marketing = save.isPending && marketingSent;

  return (
    <Card>
      <Field
        label="Prénom"
        value={form.first_name}
        onChangeText={set('first_name')}
        textContentType="givenName"
        autoComplete="given-name"
        error={err?.field('first_name')}
      />
      <Field
        label="Nom"
        value={form.last_name}
        onChangeText={set('last_name')}
        textContentType="familyName"
        autoComplete="family-name"
        error={err?.field('last_name')}
      />
      <Field
        label="Ville"
        value={form.city}
        onChangeText={set('city')}
        textContentType="addressCity"
        error={err?.field('city')}
      />
      <Field
        label="Téléphone"
        value={form.phone}
        onChangeText={set('phone')}
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        error={err?.field('phone')}
      />
      <Field label="Email" value={me.email} editable={false} />
      <AppText variant="muted">L&apos;email sert d&apos;identifiant de connexion.</AppText>
      <View style={styles.row}>
        <AppText variant="label" style={styles.grow}>
          Recevoir les actualités et promotions ChessBar
        </AppText>
        <Switch
          accessibilityLabel="Recevoir les actualités et promotions par email"
          value={marketing ? Boolean(save.variables?.marketing_opt_in) : me.marketing_opt_in}
          onValueChange={(next) => save.mutate({ marketing_opt_in: next })}
          trackColor={{ true: t.accent, false: t.border }}
          disabled={save.isPending}
        />
      </View>
      {err && !Object.keys(err.errors).length ? (
        <AppText variant="error" accessibilityLiveRegion="polite">
          {err.message}
        </AppText>
      ) : null}
      {save.isSuccess && !marketingSent && !profileChanged(me, form) ? (
        <AppText variant="muted" accessibilityLiveRegion="polite">
          Profil enregistré.
        </AppText>
      ) : null}
      <Button
        label="Enregistrer"
        loading={save.isPending && !marketing}
        disabled={!profileChanged(me, form)}
        onPress={() => save.mutate(profilePayload(form))}
      />
    </Card>
  );
}

function PasswordChange() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [errors, setErrors] = useState<PasswordErrors>({});
  const change = useMutation({
    mutationFn: () =>
      api<void>('accounts/me/password', {
        method: 'POST',
        json: { current_password: current, new_password: next },
      }),
    onSuccess: () => {
      setCurrent('');
      setNext('');
      Alert.alert(
        'Mot de passe modifié',
        'Utilise ton nouveau mot de passe à la prochaine connexion.',
      );
    },
  });
  const err = change.error instanceof ApiError ? change.error : undefined;

  function submit() {
    const found = checkPasswordChange(current, next);
    setErrors(found);
    if (!Object.keys(found).length) change.mutate();
  }

  return (
    <Card>
      <PasswordField
        label="Mot de passe actuel"
        value={current}
        onChangeText={setCurrent}
        error={errors.current_password ?? err?.field('current_password')}
      />
      <PasswordField
        label="Nouveau mot de passe"
        isNew
        value={next}
        onChangeText={setNext}
        onSubmitEditing={submit}
        error={errors.new_password ?? err?.field('new_password')}
      />
      {err && !Object.keys(err.errors).length ? (
        <AppText variant="error">{err.message}</AppText>
      ) : null}
      <Button
        label="Changer le mot de passe"
        variant="outline"
        loading={change.isPending}
        onPress={submit}
      />
    </Card>
  );
}

/** RGPD : export des données (partagé en JSON) et suppression définitive du compte. */
function MyData() {
  const { logout } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [password, setPassword] = useState('');
  const exportData = useMutation({
    mutationFn: () => api<unknown>('accounts/me/export'),
    onSuccess: (data) =>
      Share.share({
        title: 'Mes données ChessBar',
        message: JSON.stringify(data, null, 2),
      }),
    onError: (e) => Alert.alert('Export impossible', errorMessage(e)),
  });
  const remove = useMutation({
    mutationFn: () => api<void>('accounts/me', { method: 'DELETE', json: { password } }),
    onSuccess: async () => {
      await logout();
      Alert.alert('Compte supprimé', 'Ton compte ChessBar a été supprimé.');
    },
  });
  const err = remove.error instanceof ApiError ? remove.error : undefined;

  function confirmDelete() {
    if (!password) return;
    Alert.alert(
      'Supprimer mon compte ?',
      'Cette action est définitive. Tes tickets et ton abonnement en cours seront perdus.',
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Supprimer', style: 'destructive', onPress: () => remove.mutate() },
      ],
    );
  }

  return (
    <Card>
      <AppText variant="muted">
        Télécharge toutes les informations que nous détenons sur toi, ou supprime ton compte.
      </AppText>
      <Button
        label="Exporter mes données"
        variant="outline"
        loading={exportData.isPending}
        onPress={() => exportData.mutate()}
      />
      {!confirming ? (
        <Button
          label="Supprimer mon compte"
          variant="outline"
          onPress={() => setConfirming(true)}
        />
      ) : (
        <View style={styles.stack}>
          <AppText variant="error">
            Tes données personnelles seront effacées ; tes résultats de tournoi resteront anonymes.
            Cette action est définitive.
          </AppText>
          <PasswordField
            label="Confirme avec ton mot de passe"
            value={password}
            onChangeText={setPassword}
            error={err?.field('password')}
          />
          {err && !Object.keys(err.errors).length ? (
            <AppText variant="error">{err.message}</AppText>
          ) : null}
          <Button
            label="Supprimer définitivement"
            variant="danger"
            loading={remove.isPending}
            disabled={!password}
            onPress={confirmDelete}
          />
          <Button
            label="Annuler"
            variant="outline"
            onPress={() => {
              setConfirming(false);
              setPassword('');
              remove.reset();
            }}
          />
        </View>
      )}
    </Card>
  );
}

/** Mon profil : coordonnées, mot de passe, données personnelles et informations légales. */
export default function ProfileScreen() {
  const me = useMe();
  return (
    <Screen>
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
          <Section title="Coordonnées">
            <Profile me={me.data} />
          </Section>
          <Section title="Mot de passe">
            <PasswordChange />
          </Section>
          <Section title="Mes données">
            <MyData />
          </Section>
        </>
      )}
      <Section title="Informations légales">
        <Card>
          {LEGAL_PAGES.map((page) => (
            <Button
              key={page.path}
              label={page.label}
              variant="outline"
              onPress={() => WebBrowser.openBrowserAsync(`${SITE_URL}/${page.path}`)}
            />
          ))}
        </Card>
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  grow: { flex: 1 },
  stack: { gap: Spacing.sm },
});
