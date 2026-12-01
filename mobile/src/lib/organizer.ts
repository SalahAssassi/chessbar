/** Espace organisateur : statuts, actions, saisie des résultats et création d'un tournoi. */

import type { Me, Round, Tournament, TournamentStatus } from './types';

/** Rôles qui peuvent organiser (comme la tuile « Organisation » du site). */
export function canOrganize(role: Me['role'] | undefined): boolean {
  return role === 'organizer' || role === 'venue_owner' || role === 'admin';
}

export const STATUS_LABELS: Record<TournamentStatus, string> = {
  draft: 'Brouillon',
  published: 'Inscriptions ouvertes',
  ongoing: 'En cours',
  finished: 'Terminé',
  cancelled: 'Annulé',
};

export const RESULT_CHOICES = [
  { value: '1-0', label: '1 – 0' },
  { value: '1/2-1/2', label: '½ – ½' },
  { value: '0-1', label: '0 – 1' },
] as const;

export type ResultValue = (typeof RESULT_CHOICES)[number]['value'];

export type OrganizerAction = 'publish' | 'start' | 'cancel';

/** Actions possibles selon le statut (mêmes règles que la page du site). */
export function availableActions(t: Tournament): OrganizerAction[] {
  const actions: OrganizerAction[] = [];
  if (t.status === 'draft' && t.venue_approved) actions.push('publish');
  if (t.status === 'published') actions.push('start');
  if (t.status === 'draft' || t.status === 'published') actions.push('cancel');
  return actions;
}

/** Joueurs inscrits (places prises). */
export function registeredCount(t: Tournament): number {
  return t.max_players - t.spots_left;
}

/** Ronde suivante possible : système suisse, dernière ronde complète, rondes restantes. */
export function canGenerateNextRound(t: Tournament, rounds: Round[]): boolean {
  const last = rounds[rounds.length - 1];
  return t.format === 'swiss' && !!last?.is_complete && rounds.length < t.swiss_rounds;
}

/** Parties sans résultat dans la ronde en cours (hors exempts). */
export function pendingGames(round: Round): number {
  return round.games.filter((g) => g.black !== null && g.result === '').length;
}

/** « 5 », « 4,50 », « 4.5 € » → centimes ; null si le montant est invalide. */
export function parseEuros(input: string): number | null {
  const normalized = input.trim().replace(/\s|€/g, '').replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

const PLATFORM_TZ = 'Europe/Paris';

/** Décalage (ms) du fuseau `timeZone` par rapport à UTC à l'instant `utcMs`. */
function tzOffset(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return asUtc - utcMs;
}

/**
 * « 24/12/2026 » + « 19:30 » interprétés à l'heure de Paris (pas celle du téléphone),
 * pour qu'un tournoi à 19h30 soit à 19h30 au bar. Null si la date ou l'heure est invalide.
 */
export function parisDateTimeToIso(date: string, time: string): string | null {
  const d = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(date.trim());
  const h = /^(\d{1,2})[:h](\d{2})$/.exec(time.trim());
  if (!d || !h) return null;
  const [day, month, year] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const [hour, minute] = [Number(h[1]), Number(h[2])];
  if (hour > 23 || minute > 59) return null;
  const naive = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(naive);
  // Refuse le 31/02 ou le 13e mois (Date les reporterait au mois suivant)
  if (check.getUTCDate() !== day || check.getUTCMonth() !== month - 1) return null;
  let utc = naive - tzOffset(naive, PLATFORM_TZ);
  utc = naive - tzOffset(utc, PLATFORM_TZ); // seconde passe : changement d'heure
  return new Date(utc).toISOString();
}

export type TournamentDraft = {
  title: string;
  venueId: number | null;
  date: string;
  time: string;
  maxPlayers: string;
  price: string;
  timeControl: string;
  format: Tournament['format'];
  swissRounds: string;
  description: string;
};

export const EMPTY_DRAFT: TournamentDraft = {
  title: '',
  venueId: null,
  date: '',
  time: '',
  maxPlayers: '16',
  price: '5',
  timeControl: '5+3',
  format: 'auto',
  swissRounds: '5',
  description: '',
};

export type DraftErrors = Partial<Record<keyof TournamentDraft, string>>;

/**
 * Vérifie le formulaire et prépare le corps de POST tournaments (brouillon).
 * Les règles métier (dates passées, bar validé…) restent celles du serveur.
 */
export function buildTournament(draft: TournamentDraft): {
  errors: DraftErrors;
  json?: Record<string, unknown>;
} {
  const errors: DraftErrors = {};
  if (!draft.title.trim()) errors.title = 'Indique le titre du tournoi.';
  if (draft.venueId === null) errors.venueId = 'Choisis le bar.';
  const startsAt = parisDateTimeToIso(draft.date, draft.time);
  if (!startsAt) errors.date = 'Date au format JJ/MM/AAAA et heure au format HH:MM.';
  const maxPlayers = Number(draft.maxPlayers);
  if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 200) {
    errors.maxPlayers = 'Entre 2 et 200 places.';
  }
  const price = parseEuros(draft.price || '0');
  if (price === null) errors.price = 'Montant invalide (ex. 5 ou 4,50).';
  const swissRounds = Number(draft.swissRounds || 5);
  if (
    draft.format === 'swiss' &&
    (!Number.isInteger(swissRounds) || swissRounds < 1 || swissRounds > 15)
  ) {
    errors.swissRounds = 'Entre 1 et 15 rondes.';
  }
  if (Object.keys(errors).length) return { errors };
  return {
    errors,
    json: {
      title: draft.title.trim(),
      venue_id: draft.venueId,
      starts_at: startsAt,
      max_players: maxPlayers,
      ticket_price_cents: price,
      time_control: draft.timeControl.trim(),
      format: draft.format,
      swiss_rounds: swissRounds,
      description: draft.description.trim(),
      status: 'draft',
    },
  };
}

/** Bars dont le nom ou la ville contient la recherche (sans accents ni majuscules). */
export function filterVenues<T extends { name: string; city: string }>(
  venues: T[],
  search: string,
  limit = 8,
): T[] {
  const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const q = fold(search.trim());
  return venues.filter((v) => !q || fold(`${v.name} ${v.city}`).includes(q)).slice(0, limit);
}
