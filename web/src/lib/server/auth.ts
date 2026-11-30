import "server-only";

import { normalizeEmail } from "@/lib/email";

import { clientHeaders, jsonError, UNAVAILABLE } from "./forward";
import { API_URL, isSameOrigin, saveTokens, type Tokens } from "./session";

/** Connexion auprès de l'API puis dépôt des jetons dans les cookies httpOnly. */
export async function login(request: Request, email: string, password: string) {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/auth/token/`, {
      method: "POST",
      headers: { ...clientHeaders(request), "Content-Type": "application/json" },
      body: JSON.stringify({ email: normalizeEmail(email), password }),
      cache: "no-store",
    });
  } catch {
    return jsonError(UNAVAILABLE, 503);
  }
  if (res.status === 401) {
    return jsonError("Email ou mot de passe incorrect.", 401);
  }
  if (!res.ok) {
    return new Response(res.body, {
      status: res.status,
      headers: { "content-type": res.headers.get("content-type") ?? "application/json" },
    });
  }
  await saveTokens((await res.json()) as Tokens);
  return Response.json({ detail: "Connecté." });
}

export async function readJson(request: Request): Promise<Record<string, unknown> | Response> {
  if (!isSameOrigin(request)) return jsonError("Requête refusée (origine inconnue).", 403);
  try {
    const data = await request.json();
    return data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  } catch {
    return jsonError("Requête invalide.", 400);
  }
}
