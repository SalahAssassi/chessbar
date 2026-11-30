import { router } from 'expo-router';
import { useState } from 'react';

import { AppText, Button, DevApiHint, EmailField, PasswordField, Screen } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function LoginScreen() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [cause, setCause] = useState<unknown>();
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!email.trim() || !password) {
      setError('Indique ton email et ton mot de passe.');
      return;
    }
    setBusy(true);
    setError(undefined);
    setCause(undefined);
    try {
      await login(email.trim(), password);
      // L'écran disparaît de lui-même : il n'est accessible qu'aux visiteurs déconnectés
    } catch (e) {
      setCause(e);
      setError(
        e instanceof ApiError && e.status === 401
          ? 'Email ou mot de passe incorrect.'
          : e instanceof ApiError
            ? e.message
            : 'Connexion impossible.',
      );
      setBusy(false);
    }
  }

  return (
    <Screen>
      <EmailField value={email} onChangeText={setEmail} />
      <PasswordField value={password} onChangeText={setPassword} onSubmitEditing={submit} />
      {error ? (
        <AppText variant="error" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
      <DevApiHint error={cause} />
      <Button label="Me connecter" onPress={submit} loading={busy} />
      <Button
        label="Pas encore de compte ? Inscription"
        variant="outline"
        onPress={() => router.replace('/inscription')}
      />
    </Screen>
  );
}
