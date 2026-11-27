/**
 * Client de l'API côté navigateur. Tous les appels passent par le relais Next
 * (/api/backend/...), qui ajoute le jeton depuis le cookie httpOnly.
 */

export type FieldErrors = Record<string, string[] | string>;

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public errors: FieldErrors = {},
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** Premier message d'erreur d'un champ du formulaire, s'il y en a un. */
  field(name: string): string | undefined {
    const value = this.errors[name];
    return Array.isArray(value) ? value[0] : value;
  }
}

const FALLBACK = "Une erreur est survenue. Réessaie dans quelques instants.";

export async function parseError(res: Response): Promise<ApiError> {
  try {
    const data = (await res.json()) as { detail?: string; errors?: FieldErrors };
    return new ApiError(res.status, data.detail || FALLBACK, data.errors ?? {});
  } catch {
    return new ApiError(res.status, res.status === 429 ? "Trop de tentatives." : FALLBACK);
  }
}

type Json = Record<string, unknown> | unknown[];

async function request<T>(url: string, init: RequestInit & { json?: Json } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      headers: json ? { "Content-Type": "application/json", ...headers } : headers,
      body: json ? JSON.stringify(json) : rest.body,
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(0, "Connexion impossible. Vérifie ta connexion internet.");
  }
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Appel à l'API Django. `path` sans barre initiale ni finale, ex. "tournaments". */
export function api<T>(path: string, init?: RequestInit & { json?: Json }) {
  const clean = path.replace(/^\/+/, "");
  const [route, query] = clean.split("?");
  const url = `/api/backend/${route.replace(/\/+$/, "")}${query ? `?${query}` : ""}`;
  return request<T>(url, init);
}

/** Routes d'authentification du serveur Next (cookies httpOnly). */
export const auth = {
  login: (email: string, password: string) =>
    request<{ detail: string }>("/api/auth/login", {
      method: "POST",
      json: { email, password },
    }),
  register: (data: Record<string, unknown>) =>
    request<{ detail: string }>("/api/auth/register", { method: "POST", json: data }),
  logout: () => request<{ detail: string }>("/api/auth/logout", { method: "POST" }),
};

export type Paginated<T> = {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
};
