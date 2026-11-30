/** Boîte de réception (sans push) : mêmes notifications que sur le site. */

export type InboxItem = {
  id: number;
  kind: string;
  title: string;
  body: string;
  /** Chemin du site (« tournois/blitz-du-mardi ») ou adresse complète (campagnes). */
  url: string;
  is_read: boolean;
  created_at: string;
};

export type Destination =
  | { pathname: '/tournois/[slug]'; params: { slug: string } }
  | { pathname: '/academie/[slug]'; params: { slug: string } }
  | { pathname: '/tournois' | '/carte' | '/academie' | '/compte' | '/fidelite' | '/offres' }
  | { web: string }
  | null;

/**
 * Écran de l'app correspondant au lien d'une notification ; à défaut, la page du site
 * (`web`, chemin relatif ou adresse complète) ; null si la notification n'a pas de lien.
 */
export function destinationFor(url: string): Destination {
  const raw = url.trim();
  if (!raw) return null;
  if (/^https?:\/\//.test(raw)) return { web: raw };
  const path = raw
    .replace(/^\/+/, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');
  const [section, slug, extra] = path.split('/');
  if (section === 'tournois' && slug && !extra) {
    return { pathname: '/tournois/[slug]', params: { slug } };
  }
  if (section === 'academie' && slug && !extra) {
    return { pathname: '/academie/[slug]', params: { slug } };
  }
  const SECTIONS = {
    tournois: '/tournois',
    carte: '/carte',
    academie: '/academie',
    tarifs: '/offres',
    espace: '/compte',
  } as const;
  if (!slug && section in SECTIONS) {
    return { pathname: SECTIONS[section as keyof typeof SECTIONS] };
  }
  if (section === 'espace') {
    return { pathname: slug === 'fidelite' ? '/fidelite' : '/compte' };
  }
  return { web: path };
}

/** Texte du badge de l'onglet : rien à 0, « 9+ » au-delà de 9. */
export function badgeText(unread: number): string | undefined {
  if (unread <= 0) return undefined;
  return unread > 9 ? '9+' : String(unread);
}
