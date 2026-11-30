/** Logique des tournois partagée par les écrans (pure, donc testée sans téléphone). */

import { formatDay } from './format';
import type { MyRegistration, PaymentMethod, Tournament, TournamentStatus } from './types';

export const PERIODS = [
  { value: '', label: 'À venir' },
  { value: '7', label: '7 jours' },
  { value: '30', label: '30 jours' },
] as const;

export type Period = (typeof PERIODS)[number]['value'];

/** Même requête que la liste du site : tournois publiés à venir, filtrés par ville et période. */
export function tournamentsQuery(
  city: string,
  days: Period,
  page: number,
  now = new Date(),
): string {
  const params = new URLSearchParams({
    status: 'published',
    starts_at__gte: now.toISOString(),
    page: String(page),
  });
  if (city.trim()) params.set('venue__city__iexact', city.trim());
  if (days) {
    const end = new Date(now);
    end.setDate(end.getDate() + Number(days));
    params.set('starts_at__lte', end.toISOString());
  }
  return `tournaments?${params}`;
}

export type DaySection = { title: string; data: Tournament[] };

/** Regroupe les tournois par jour (heure de Paris), dans l'ordre reçu. */
export function groupByDay(tournaments: Tournament[]): DaySection[] {
  const sections: DaySection[] = [];
  for (const t of tournaments) {
    const title = formatDay(t.starts_at);
    const last = sections[sections.length - 1];
    if (last?.title === title) last.data.push(t);
    else sections.push({ title, data: [t] });
  }
  return sections;
}

export function spotsLabel(t: Tournament): string | null {
  if (t.status !== 'published') return null;
  if (t.spots_left === 0) return 'Complet';
  return `${t.spots_left} ${t.spots_left > 1 ? 'places libres' : 'place libre'}`;
}

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  free: 'inscription gratuite',
  card: 'paiement par carte',
  ticket: 'un ticket de ton solde',
  subscription: 'ton abonnement',
};

export const STATUS_MESSAGES: Partial<Record<TournamentStatus, string>> = {
  ongoing: 'Le tournoi a commencé : les inscriptions sont closes.',
  finished: 'Ce tournoi est terminé.',
  cancelled: 'Ce tournoi a été annulé.',
  draft: "Ce tournoi n'est pas encore ouvert aux inscriptions.",
};

export type BookingInput = {
  tournament: Tournament;
  signedIn: boolean;
  registration: MyRegistration | null | undefined;
  /** Phase finale : undefined tant qu'on ne sait pas, null si non qualifié. */
  qualification?: { free_entry: boolean } | null;
  tickets: number;
  subscriptionRemaining: number;
};

/** Ce que le bloc « Réserver » doit proposer : mêmes règles que la fiche du site. */
export type BookingView =
  | { kind: 'confirmed'; method: PaymentMethod; canUnregister: boolean }
  | { kind: 'pending_payment' }
  | { kind: 'closed'; message: string }
  | { kind: 'sign_in' }
  | { kind: 'not_qualified' }
  | { kind: 'free'; offered: boolean }
  | { kind: 'paid'; price: number; tickets: number; subscriptionRemaining: number };

export function bookingView(input: BookingInput): BookingView {
  const { tournament: t, registration: reg } = input;
  if (reg?.status === 'confirmed') {
    return {
      kind: 'confirmed',
      method: reg.payment_method,
      canUnregister: t.status === 'published',
    };
  }
  if (reg?.status === 'pending_payment') return { kind: 'pending_payment' };
  const statusMessage = STATUS_MESSAGES[t.status];
  if (statusMessage) return { kind: 'closed', message: statusMessage };
  if (!t.registration_open) {
    return {
      kind: 'closed',
      message: t.spots_left === 0 ? 'Ce tournoi est complet.' : 'Les inscriptions sont fermées.',
    };
  }
  if (!input.signedIn) return { kind: 'sign_in' };
  if (t.final !== null && !input.qualification) return { kind: 'not_qualified' };
  const offered = input.qualification?.free_entry ?? false;
  if (t.ticket_price_cents === 0 || offered) return { kind: 'free', offered };
  return {
    kind: 'paid',
    price: t.ticket_price_cents,
    tickets: input.tickets,
    subscriptionRemaining: input.subscriptionRemaining,
  };
}

export const RESULT_LABELS: Record<'' | '1-0' | '0-1' | '1/2-1/2' | 'bye', string> = {
  '': 'en cours',
  '1-0': '1 – 0',
  '0-1': '0 – 1',
  '1/2-1/2': '½ – ½',
  bye: 'exempt',
};
