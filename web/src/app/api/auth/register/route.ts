import { login, readJson } from "@/lib/server/auth";
import { clientHeaders, jsonError, UNAVAILABLE } from "@/lib/server/forward";
import { API_URL } from "@/lib/server/session";

/** Inscription puis connexion automatique. */
export async function POST(request: Request) {
  const data = await readJson(request);
  if (data instanceof Response) return data;
  let res: Response;
  try {
    res = await fetch(`${API_URL}/accounts/register/`, {
      method: "POST",
      headers: { ...clientHeaders(request), "Content-Type": "application/json" },
      body: JSON.stringify(data),
      cache: "no-store",
    });
  } catch {
    return jsonError(UNAVAILABLE, 503);
  }
  if (!res.ok) {
    return new Response(res.body, {
      status: res.status,
      headers: { "content-type": res.headers.get("content-type") ?? "application/json" },
    });
  }
  return login(request, String(data.email ?? ""), String(data.password ?? ""));
}
