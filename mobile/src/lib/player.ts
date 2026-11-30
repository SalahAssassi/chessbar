/** Calculs d'affichage de l'espace joueur (purs, donc testés sans téléphone). */

import type { RegistrationWithTournament } from './types';

/** « 58,3 % » */
export function pct(value: number): string {
  return `${String(value).replace('.', ',')} %`;
}

/** Inscriptions à venir et historique (terminé, annulé ou déjà commencé), comme sur le site. */
export function splitRegistrations(registrations: RegistrationWithTournament[], now: number) {
  const isPast = (r: RegistrationWithTournament) =>
    ['finished', 'cancelled'].includes(r.tournament.status) ||
    new Date(r.tournament.starts_at).getTime() < now;
  return {
    upcoming: registrations.filter((r) => !isPast(r)),
    past: registrations.filter(isPast),
  };
}

/** Progression vers le ticket offert (un tous les 10 achetés), entre 0 et 1. */
export function freeTicketProgress(ticketsUntilFree: number): number {
  return Math.min(1, Math.max(0, (10 - ticketsUntilFree) / 10));
}

export type ChartPoint = { x: number; y: number; rating: number; played_at: string };

/**
 * Points du graphique Elo dans un cadre `width` × `height` (marges comprises) :
 * l'axe vertical suit le minimum et le maximum, avec une marge de 10 points d'Elo.
 */
export function eloChart(
  history: { played_at: string; rating: number }[],
  width: number,
  height: number,
  pad = { top: 12, right: 12, bottom: 12, left: 12 },
): { points: ChartPoint[]; min: number; max: number } {
  if (!history.length) return { points: [], min: 0, max: 0 };
  const ratings = history.map((h) => h.rating);
  const min = Math.min(...ratings) - 10;
  const max = Math.max(...ratings) + 10;
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const points = history.map((h, i) => ({
    x: pad.left + (history.length === 1 ? innerW / 2 : (i / (history.length - 1)) * innerW),
    y: pad.top + innerH - ((h.rating - min) / (max - min)) * innerH,
    rating: h.rating,
    played_at: h.played_at,
  }));
  return { points, min, max };
}
