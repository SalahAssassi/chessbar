import { ApiError } from "./api";

const STRIPE_HOSTS = new Set(["checkout.stripe.com", "connect.stripe.com"]);

/** Seules les pages hébergées par Stripe (Checkout, onboarding Connect) sont acceptées. */
export function isStripeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && STRIPE_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

/** Redirige vers une page Stripe renvoyée par l'API, après vérification de l'adresse. */
export function goToStripe(url: string): void {
  if (!isStripeUrl(url)) throw new ApiError(0, "Lien de paiement invalide.");
  window.location.assign(url);
}
