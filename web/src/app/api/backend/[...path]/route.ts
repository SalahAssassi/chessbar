import { forward, jsonError } from "@/lib/server/forward";
import { isSameOrigin } from "@/lib/server/session";

/**
 * Relais vers l'API Django : /api/backend/<chemin> → API_URL/<chemin>.
 * Le jeton d'accès est ajouté côté serveur depuis le cookie httpOnly.
 */
type Context = RouteContext<"/api/backend/[...path]">;

const SAFE_PATH = /^[\w\-./]+$/;

async function handle(request: Request, ctx: Context) {
  const { path } = await ctx.params;
  const joined = path.join("/");
  if (!SAFE_PATH.test(joined) || joined.includes("..")) {
    return jsonError("Chemin invalide.", 400);
  }
  if (request.method !== "GET" && !isSameOrigin(request)) {
    return jsonError("Requête refusée (origine inconnue).", 403);
  }
  const search = new URL(request.url).search;
  // Django attend une barre oblique finale sur ses routes
  return forward({ method: request.method, path: `${joined}/`, search, request });
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const PUT = handle;
export const DELETE = handle;
