import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { api, ApiError, MESSAGES, setSessionExpiredHandler, TIMEOUT_MS } from './api';
import { API_URL } from './config';

// Trousseau simulé en mémoire
const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => void mockStore.set(key, value)),
  deleteItemAsync: jest.fn(async (key: string) => void mockStore.delete(key)),
}));

const fetchMock = jest.fn<typeof fetch>();
globalThis.fetch = fetchMock as unknown as typeof fetch;

function reply(status: number, body?: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (body === undefined) throw new SyntaxError('pas de JSON');
      return body;
    },
  } as Response;
}

function signIn(access = 'old-access', refresh = 'refresh-token') {
  mockStore.set('chessbar.access', access);
  mockStore.set('chessbar.refresh', refresh);
}

async function failure(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error("L'appel aurait dû échouer");
}

beforeEach(() => {
  mockStore.clear();
  fetchMock.mockReset();
  setSessionExpiredHandler(() => {});
});

describe('serveur injoignable', () => {
  it('donne un message réseau et garde l’adresse appelée', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    const error = await failure(api('accounts/me'));
    expect(error.kind).toBe('network');
    expect(error.status).toBe(0);
    expect(error.message).toBe(MESSAGES.network);
    expect(error.url).toBe(`${API_URL}/accounts/me/`);
  });

  it('abandonne après le délai maximal', async () => {
    jest.useFakeTimers();
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) =>
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
    );
    const pending = failure(api('venues'));
    await jest.advanceTimersByTimeAsync(TIMEOUT_MS);
    const error = await pending;
    jest.useRealTimers();
    expect(error.kind).toBe('network');
    expect(error.message).toBe(MESSAGES.timeout);
  });

  it('ne déconnecte pas si le renouvellement échoue faute de réseau', async () => {
    signIn();
    const expired = jest.fn();
    setSessionExpiredHandler(expired);
    fetchMock
      .mockResolvedValueOnce(reply(401, { detail: 'Jeton expiré' }))
      .mockRejectedValueOnce(new TypeError('Network request failed'));
    const error = await failure(api('accounts/me'));
    expect(error.kind).toBe('network');
    expect(expired).not.toHaveBeenCalled();
    expect(mockStore.get('chessbar.refresh')).toBe('refresh-token');
  });
});

describe('session expirée', () => {
  it('renouvelle le jeton sur un 401 et rejoue la requête', async () => {
    signIn();
    fetchMock
      .mockResolvedValueOnce(reply(401, { detail: 'Jeton expiré' }))
      .mockResolvedValueOnce(reply(200, { access: 'new-access' }))
      .mockResolvedValueOnce(reply(200, { first_name: 'Salah' }));
    await expect(api('accounts/me')).resolves.toEqual({ first_name: 'Salah' });
    const [, , [, retried]] = fetchMock.mock.calls;
    expect((retried?.headers as Record<string, string>).Authorization).toBe('Bearer new-access');
    expect(mockStore.get('chessbar.access')).toBe('new-access');
  });

  it('déconnecte et prévient quand le renouvellement est refusé', async () => {
    signIn();
    const expired = jest.fn();
    setSessionExpiredHandler(expired);
    fetchMock
      .mockResolvedValueOnce(reply(401, { detail: 'Jeton expiré' }))
      .mockResolvedValueOnce(reply(401, { detail: 'Jeton invalide' }));
    const error = await failure(api('accounts/me'));
    expect(error.kind).toBe('session');
    expect(error.message).toBe(MESSAGES.session);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(mockStore.size).toBe(0);
  });

  it('garde le message de l’API pour un mauvais mot de passe (pas une session)', async () => {
    fetchMock.mockResolvedValueOnce(reply(401, { detail: 'Identifiants invalides.' }));
    const error = await failure(api('auth/token', { method: 'POST', auth: false, json: {} }));
    expect(error.kind).toBe('request');
    expect(error.message).toBe('Identifiants invalides.');
  });
});

describe('erreur serveur', () => {
  it('remplace la page d’erreur 5xx par un message clair', async () => {
    fetchMock.mockResolvedValueOnce(reply(502));
    const error = await failure(api('venues'));
    expect(error.kind).toBe('server');
    expect(error.status).toBe(502);
    expect(error.message).toBe(MESSAGES.server);
  });

  it('ne déconnecte pas si le renouvellement tombe sur une erreur serveur', async () => {
    signIn();
    const expired = jest.fn();
    setSessionExpiredHandler(expired);
    fetchMock
      .mockResolvedValueOnce(reply(401, { detail: 'Jeton expiré' }))
      .mockResolvedValueOnce(reply(500));
    const error = await failure(api('accounts/me'));
    expect(error.kind).toBe('server');
    expect(expired).not.toHaveBeenCalled();
  });
});
