import "server-only";

import { API_URL, accessToken, refreshTokens } from "./session";

/** En-têtes de réponse de l'API qu'on renvoie tels quels au navigateur. */
const PASSTHROUGH = ["content-type", "content-disposition", "cache-control"];

export function clientHeaders(request: Request): Record<string, string> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const forwarded = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  // L'API limite le débit par adresse IP : elle doit voir celle du visiteur, pas la nôtre
  if (forwarded || realIp) headers["X-Forwarded-For"] = forwarded ?? realIp ?? "";
  return headers;
}

type ForwardOptions = { method: string; path: string; search?: string; request: Request };

async function call(options: ForwardOptions, token: string | null, body?: ArrayBuffer) {
  const headers = clientHeaders(options.request);
  const contentType = options.request.headers.get("content-type");
  if (contentType) headers["Content-Type"] = contentType;
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(`${API_URL}/${options.path}${options.search ?? ""}`, {
    method: options.method,
    headers,
    body: body && body.byteLength ? body : undefined,
    cache: "no-store",
    redirect: "manual",
  });
}

/** Relaie un appel vers l'API Django, avec le jeton de la session et un rafraîchissement. */
export async function forward(options: ForwardOptions): Promise<Response> {
  const hasBody = !["GET", "HEAD"].includes(options.method);
  const body = hasBody ? await options.request.arrayBuffer() : undefined;
  let upstream: Response;
  try {
    let token = await accessToken();
    if (!token) token = await refreshTokens();
    upstream = await call(options, token, body);
    if (upstream.status === 401 && token) {
      const renewed = await refreshTokens();
      if (renewed) upstream = await call(options, renewed, body);
    }
  } catch {
    return jsonError(UNAVAILABLE, 503);
  }
  const headers = new Headers();
  for (const name of PASSTHROUGH) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.status === 204 ? null : upstream.body, {
    status: upstream.status,
    headers,
  });
}

export const UNAVAILABLE = "Le service est momentanément indisponible. Réessaie plus tard.";

export function jsonError(detail: string, status: number) {
  return Response.json({ detail }, { status });
}
