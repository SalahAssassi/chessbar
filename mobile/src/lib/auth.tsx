import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { api, isTransient, setSessionExpiredHandler } from './api';
import { clearTokens, readTokens, saveTokens, type Tokens } from './tokens';
import type { Me } from './types';

type Status = 'loading' | 'signedOut' | 'signedIn';

export type RegisterData = {
  first_name: string;
  last_name: string;
  email: string;
  password: string;
  city?: string;
  role: 'player' | 'venue_owner';
  referral_code?: string;
  accept_terms: boolean;
  marketing_opt_in: boolean;
};

type AuthValue = {
  status: Status;
  /** Vrai quand la déconnexion vient d'une session expirée (et non d'un clic). */
  sessionExpired: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export const ME_KEY = ['me'] as const;

/** Même normalisation que l'API : sans espaces et en minuscules. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const client = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    readTokens()
      .then((tokens) => setStatus(tokens ? 'signedIn' : 'signedOut'))
      .catch(() => setStatus('signedOut'));
  }, []);

  const signOut = useCallback(() => {
    setStatus('signedOut');
    client.clear(); // aucune donnée du compte précédent ne reste en mémoire
  }, [client]);

  useEffect(
    () =>
      setSessionExpiredHandler(() => {
        setSessionExpired(true);
        signOut();
      }),
    [signOut],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const tokens = await api<Tokens>('auth/token', {
        method: 'POST',
        json: { email: normalizeEmail(email), password },
        auth: false,
      });
      await saveTokens(tokens);
      client.clear();
      setSessionExpired(false);
      setStatus('signedIn');
    },
    [client],
  );

  const register = useCallback(
    async (data: RegisterData) => {
      const email = normalizeEmail(data.email);
      await api<Me>('accounts/register', {
        method: 'POST',
        json: { ...data, email },
        auth: false,
      });
      await login(email, data.password);
    },
    [login],
  );

  const logout = useCallback(async () => {
    await clearTokens();
    setSessionExpired(false);
    signOut();
  }, [signOut]);

  const value = useMemo(
    () => ({ status, sessionExpired, login, register, logout }),
    [status, sessionExpired, login, register, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth doit être utilisé dans <AuthProvider>.');
  return value;
}

/** Délai entre deux tentatives quand le serveur est injoignable. */
export const ME_RETRY_MS = 10_000;

/**
 * Utilisateur connecté. Si le serveur est injoignable, le profil est redemandé toutes
 * les 10 s (et au retour au premier plan) : le prénom revient dès que la connexion revient.
 */
export function useMe() {
  const { status } = useAuth();
  return useQuery({
    queryKey: ME_KEY,
    enabled: status === 'signedIn',
    queryFn: () => api<Me>('accounts/me'),
    refetchInterval: (query) => (isTransient(query.state.error) ? ME_RETRY_MS : false),
  });
}
