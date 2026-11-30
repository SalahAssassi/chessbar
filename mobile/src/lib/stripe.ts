const STRIPE_HOSTS = new Set(['checkout.stripe.com', 'connect.stripe.com']);

/** Seules les pages hébergées par Stripe (Checkout) sont ouvertes, comme sur le site. */
export function isStripeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && STRIPE_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}
