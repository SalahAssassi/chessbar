/** Chemin de retour après connexion : uniquement un chemin interne (pas de redirection ouverte). */
export function safeNext(value: string | null | undefined, fallback = "/espace"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return fallback;
  }
  return value;
}
