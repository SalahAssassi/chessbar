import "server-only";

import { cookies } from "next/headers";

/**
 * Session côté serveur : les jetons JWT de l'API Django vivent uniquement dans des
 * cookies httpOnly. Le JavaScript du navigateur n'y a jamais accès (protection XSS).
 */

export const API_URL = (process.env.CHESSBAR_API_URL ?? "http://127.0.0.1:8000/api/v1").replace(
  /\/$/,
  "",
);

export const ACCESS_COOKIE = "cb_access";
export const REFRESH_COOKIE = "cb_refresh";
const ACCESS_MAX_AGE = 30 * 60; // aligné sur SIMPLE_JWT.ACCESS_TOKEN_LIFETIME
const REFRESH_MAX_AGE = 7 * 24 * 60 * 60;

export type Tokens = { access: string; refresh?: string };

const baseCookie = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

export async function saveTokens(tokens: Tokens) {
  const store = await cookies();
  store.set(ACCESS_COOKIE, tokens.access, { ...baseCookie, maxAge: ACCESS_MAX_AGE });
  if (tokens.refresh) {
    store.set(REFRESH_COOKIE, tokens.refresh, { ...baseCookie, maxAge: REFRESH_MAX_AGE });
  }
}

export async function clearTokens() {
  const store = await cookies();
  store.delete(ACCESS_COOKIE);
  store.delete(REFRESH_COOKIE);
}

/** Échange le jeton de rafraîchissement contre un nouveau jeton d'accès (rotation). */
export async function refreshTokens(): Promise<string | null> {
  const store = await cookies();
  const refresh = store.get(REFRESH_COOKIE)?.value;
  if (!refresh) return null;
  const res = await fetch(`${API_URL}/auth/token/refresh/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh }),
    cache: "no-store",
  });
  if (!res.ok) {
    await clearTokens();
    return null;
  }
  const tokens = (await res.json()) as Tokens;
  await saveTokens(tokens);
  return tokens.access;
}

export async function accessToken(): Promise<string | null> {
  const store = await cookies();
  return store.get(ACCESS_COOKIE)?.value ?? null;
}

/**
 * Requête mutante (POST, PATCH…) : n'accepte que les appels venant de notre propre site.
 * Les cookies SameSite=Lax bloquent déjà la plupart des cas ; ce contrôle couvre le reste.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
