/** Classements Elo et phases finales (miroir de /classements et /championnats du site). */

import type { Season, SeasonFinal } from './types';

/** « current » : saison en cours ; « » : classement général ; sinon l'identifiant de saison. */
export type SeasonChoice = string;

/** Choix de saison proposés : en cours, général, puis les saisons passées. */
export function seasonOptions(seasons: Season[] = []): { value: SeasonChoice; label: string }[] {
  return [
    { value: 'current', label: 'Saison en cours' },
    { value: '', label: 'Classement général' },
    ...seasons.map((s) => ({ value: String(s.id), label: s.name })),
  ];
}

/** Même requête que le site : `ratings/leaderboard?page=…&season=…&city=…`. */
export function leaderboardQuery(season: SeasonChoice, city: string, page: number): string {
  const params = new URLSearchParams({ page: String(page) });
  if (season) params.set('season', season);
  if (city.trim()) params.set('city', city.trim());
  return `ratings/leaderboard?${params}`;
}

export function finalTitle(final: Pick<SeasonFinal, 'kind' | 'city'>): string {
  return final.kind === 'legends' ? 'Tournoi des Légendes' : `Championnat de ${final.city}`;
}

/** Phases finales regroupées par saison, dans l'ordre reçu de l'API (plus récentes d'abord). */
export function groupBySeason(finals: SeasonFinal[]): { title: string; data: SeasonFinal[] }[] {
  const groups = new Map<string, SeasonFinal[]>();
  for (const final of finals) {
    groups.set(final.season_name, [...(groups.get(final.season_name) ?? []), final]);
  }
  return [...groups].map(([title, data]) => ({ title, data }));
}

/** Identifiant public d'un joueur (UUID) : refuse une adresse mal formée avant tout appel. */
export function isPublicId(value: string | undefined): value is string {
  return !!value && /^[0-9a-f-]{36}$/i.test(value);
}
