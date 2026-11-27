import "server-only";

import { API_URL } from "./session";

/**
 * Lecture publique de l'API depuis un composant serveur (pages indexées : SEO).
 * Renvoie `null` si la ressource n'existe pas ; lève une erreur sinon.
 * Sous Cache Components, le composant appelant doit être enveloppé dans <Suspense>.
 */
export async function publicApi<T>(path: string): Promise<T | null> {
  const res = await fetch(`${API_URL}/${path.replace(/^\/+/, "")}`, {
    headers: { Accept: "application/json" },
    cache: "no-store", // données vivantes (places restantes) : à afficher sous <Suspense>
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`API ${res.status} sur ${path}`);
  return (await res.json()) as T;
}
