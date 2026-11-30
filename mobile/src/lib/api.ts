/**
 * Client de l'API ChessBar. Ajoute le jeton d'accès, le renouvelle une fois sur un 401
 * (jeton expiré), et transforme les erreurs en messages lisibles ({"detail": "..."}).
 *
 * Chaque erreur porte un `kind` pour que l'écran sache quoi dire :
 * - network : serveur injoignable (pas de réseau, mauvaise adresse, délai dépassé) ;
 * - session : session expirée, l'utilisateur doit se reconnecter ;
 * - server  : erreur du serveur (5xx) ;
 * - request : requête refusée (4xx), le message vient de l'API.
 */

import { API_URL } from './config';
import { clearTokens, readTokens, saveTokens, type Tokens } from './tokens';

export type FieldErrors = Record<string, string[] | string>;

export type ApiErrorKind = 'network' | 'session' | 'server' | 'request';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public errors: FieldErrors = {},
    public kind: ApiErrorKind = kindOf(status),
    /** Adresse appelée, affichée en développement pour diagnostiquer. */
    public url?: string,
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

function kindOf(status: number): ApiErrorKind {
  if (status === 0) return 'network';
  if (status >= 500) return 'server';
  return 'request';
}

const FALLBACK = 'Une erreur est survenue. Réessaie dans quelques instants.';
export const MESSAGES = {
  network: 'Impossible de joindre le serveur ChessBar. Vérifie ta connexion internet.',
  timeout: 'Le serveur ChessBar ne répond pas. Réessaie dans quelques instants.',
  session: 'Ta session a expiré. Reconnecte-toi pour continuer.',
  server: 'Le serveur ChessBar rencontre un problème. Réessaie dans quelques instants.',
} as const;

/** Délai maximal d'une requête : au-delà, on considère le serveur injoignable. */
export const TIMEOUT_MS = 15_000;

/** Appelé quand la session ne peut plus être renouvelée (déconnexion forcée). */
let onSessionExpired: () => void = () => {};
export function setSessionExpiredHandler(handler: () => void) {
  onSessionExpired = handler;
}

async function parseError(res: Response, address: string): Promise<ApiError> {
  // 5xx : la réponse est souvent une page HTML de Django, inutile pour l'utilisateur
  if (res.status >= 500) return new ApiError(res.status, MESSAGES.server, {}, 'server', address);
  try {
    const data = (await res.json()) as { detail?: string; errors?: FieldErrors };
    return new ApiError(res.status, data.detail || FALLBACK, data.errors ?? {}, undefined, address);
  } catch {
    const message = res.status === 429 ? 'Trop de tentatives.' : FALLBACK;
    return new ApiError(res.status, message, {}, undefined, address);
  }
}

function url(path: string): string {
  const [route, query] = path.replace(/^\/+/, '').split('?');
  return `${API_URL}/${route.replace(/\/+$/, '')}/${query ? `?${query}` : ''}`;
}

async function send(path: string, init: RequestInit, token?: string): Promise<Response> {
  const address = url(path);
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, TIMEOUT_MS);
  try {
    return await fetch(address, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(0, timedOut ? MESSAGES.timeout : MESSAGES.network, {}, 'network', address);
  } finally {
    clearTimeout(timer);
  }
}

// Un seul renouvellement à la fois, même si plusieurs requêtes échouent ensemble
let refreshing: Promise<Tokens | null> | null = null;

/**
 * Renouvelle le jeton d'accès. Renvoie null si le serveur refuse le jeton de
 * renouvellement (session terminée). Une panne réseau ou serveur remonte en erreur :
 * on ne déconnecte pas quelqu'un parce que le Wi-Fi a coupé.
 */
async function refresh(tokens: Tokens): Promise<Tokens | null> {
  refreshing ??= (async () => {
    const res = await send('auth/token/refresh', {
      method: 'POST',
      body: JSON.stringify({ refresh: tokens.refresh }),
    });
    if (res.status >= 500) throw await parseError(res, url('auth/token/refresh'));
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
      throw new ApiError(401, MESSAGES.session, {}, 'session', url(path));
    }
  }
  if (!res.ok) throw await parseError(res, url(path));
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Message à afficher pour une erreur quelconque. */
export function errorMessage(error: unknown, fallback = FALLBACK): string {
  return error instanceof ApiError ? error.message : fallback;
}

/** Erreur passagère (réseau, serveur) : la requête vaut la peine d'être relancée seule. */
export function isTransient(error: unknown): boolean {
  return error instanceof ApiError && (error.kind === 'network' || error.kind === 'server');
}

export type Paginated<T> = {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
};
