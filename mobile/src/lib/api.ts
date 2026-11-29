/**
 * Client de l'API ChessBar. Ajoute le jeton d'accès, le renouvelle une fois sur un 401
 * (jeton expiré), et transforme les erreurs en messages lisibles ({"detail": "..."}).
 */

import { API_URL } from './config';
import { clearTokens, readTokens, saveTokens, type Tokens } from './tokens';

export type FieldErrors = Record<string, string[] | string>;

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public errors: FieldErrors = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Premier message d'erreur d'un champ du formulaire. */
  field(name: string): string | undefined {
    const value = this.errors[name];
    return Array.isArray(value) ? value[0] : value;
  }
}

const FALLBACK = 'Une erreur est survenue. Réessaie dans quelques instants.';
const OFFLINE = 'Connexion impossible. Vérifie ta connexion internet.';

/** Appelé quand la session ne peut plus être renouvelée (déconnexion forcée). */
let onSessionExpired: () => void = () => {};
export function setSessionExpiredHandler(handler: () => void) {
  onSessionExpired = handler;
}

async function parseError(res: Response): Promise<ApiError> {
  try {
    const data = (await res.json()) as { detail?: string; errors?: FieldErrors };
    return new ApiError(res.status, data.detail || FALLBACK, data.errors ?? {});
  } catch {
    return new ApiError(res.status, res.status === 429 ? 'Trop de tentatives.' : FALLBACK);
  }
}

function url(path: string): string {
  const [route, query] = path.replace(/^\/+/, '').split('?');
  return `${API_URL}/${route.replace(/\/+$/, '')}/${query ? `?${query}` : ''}`;
}

async function send(path: string, init: RequestInit, token?: string): Promise<Response> {
  try {
    return await fetch(url(path), {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(0, OFFLINE);
  }
}

// Un seul renouvellement à la fois, même si plusieurs requêtes échouent ensemble
let refreshing: Promise<Tokens | null> | null = null;

async function refresh(tokens: Tokens): Promise<Tokens | null> {
  refreshing ??= (async () => {
    const res = await send('auth/token/refresh', {
      method: 'POST',
      body: JSON.stringify({ refresh: tokens.refresh }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { access: string; refresh?: string };
    const next = { access: data.access, refresh: data.refresh ?? tokens.refresh };
    await saveTokens(next);
    return next;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

type Options = Omit<RequestInit, 'body'> & { json?: unknown; auth?: boolean };

/** Appel à l'API. `path` sans barre initiale, ex. "tournaments" ou "accounts/me". */
export async function api<T>(path: string, options: Options = {}): Promise<T> {
  const { json, auth = true, ...init } = options;
  const body = json === undefined ? undefined : JSON.stringify(json);
  const tokens = auth ? await readTokens() : null;
  let res = await send(path, { ...init, body }, tokens?.access);
  if (res.status === 401 && tokens) {
    const renewed = await refresh(tokens);
    if (renewed) {
      res = await send(path, { ...init, body }, renewed.access);
    } else {
      await clearTokens();
      onSessionExpired();
    }
  }
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export type Paginated<T> = {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
};
