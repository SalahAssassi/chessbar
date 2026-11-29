/**
 * Adresses de l'API et du site. En développement sur émulateur Android, l'ordinateur
 * hôte est joignable en 10.0.2.2 ; sur un vrai téléphone, utiliser l'IP locale du PC.
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://127.0.0.1:8000/api/v1').replace(
  /\/+$/,
  '',
);

export const SITE_URL = (process.env.EXPO_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(
  /\/+$/,
  '',
);
