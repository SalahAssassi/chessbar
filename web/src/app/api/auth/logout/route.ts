import { jsonError } from "@/lib/server/forward";
import { clearTokens, isSameOrigin } from "@/lib/server/session";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return jsonError("Requête refusée (origine inconnue).", 403);
  await clearTokens();
  return Response.json({ detail: "Déconnecté." });
}
