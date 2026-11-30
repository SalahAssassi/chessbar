import * as WebBrowser from 'expo-web-browser';

import { api, ApiError } from './api';
import { isStripeUrl } from './stripe';

/**
 * Paiement Stripe Checkout dans le navigateur intégré : l'API crée la session (`path`, ex.
 * « ticketing/packs/1/checkout »), on n'ouvre que des pages Stripe. La promesse se résout
 * au retour dans l'app ; la confirmation arrive ensuite par le webhook (à redemander à l'API).
 */
export async function openCheckout(path: string, json?: Record<string, unknown>): Promise<void> {
  const res = await api<{ checkout_url: string }>(
    path,
    json === undefined ? { method: 'POST' } : { method: 'POST', json },
  );
  if (!isStripeUrl(res.checkout_url)) throw new ApiError(0, 'Lien de paiement invalide.');
  await WebBrowser.openBrowserAsync(res.checkout_url);
}
