import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { api, setSessionExpiredHandler } from './api';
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
  login: (email: string, password: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthValue | null>(null);

export const ME_KEY = ['me'] as const;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const client = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');

  useEffect(() => {
    readTokens()
      .then((tokens) => setStatus(tokens ? 'signedIn' : 'signedOut'))
      .catch(() => setStatus('signedOut'));
  }, []);

  const signOut = useCallback(() => {
    setStatus('signedOut');
    client.clear(); // aucune donnée du compte précédent ne reste en mémoire
  }, [client]);

  useEffect(() => setSessionExpiredHandler(signOut), [signOut]);

  const login = useCallback(
    async (email: string, password: string) => {
      const tokens = await api<Tokens>('auth/token', {
        method: 'POST',
        json: { email, password },
        auth: false,
      });
      await saveTokens(tokens);
      client.clear();
      setStatus('signedIn');
    },
    [client],
  );

  const register = useCallback(
    async (data: RegisterData) => {
      await api<Me>('accounts/register', { method: 'POST', json: data, auth: false });
      await login(data.email, data.password);
    },
    [login],
  );

  const logout = useCallback(async () => {
    await clearTokens();
    signOut();
  }, [signOut]);

  const value = useMemo(
    () => ({ status, login, register, logout }),
    [status, login, register, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth doit être utilisé dans <AuthProvider>.');
  return value;
}

/** Utilisateur connecté (null si personne n'est connecté). */
export function useMe() {
  const { status } = useAuth();
  return useQuery({
    queryKey: ME_KEY,
    enabled: status === 'signedIn',
    queryFn: () => api<Me>('accounts/me'),
  });
}
