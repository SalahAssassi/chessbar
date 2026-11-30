/** Données de la carte : bars (toutes les pages de l'API) et prochains tournois d'un bar. */

import { api, type Paginated } from "@/lib/api";
import type { Tournament, Venue } from "@/lib/types";

export type MapFilters = { city: string; from: string; to: string };

/** Point affichable sur la carte : uniquement les bars géolocalisés. */
export type MapPoint = {
  slug: string;
  name: string;
  latitude: number;
  longitude: number;
  upcoming: number;
};

/** Carte cadrée sur tout le continent européen : ouest, sud, est, nord. */
export const EUROPE_BOUNDS: [number, number, number, number] = [-25, 34, 45, 72];

const mercatorY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

/**
 * Position d'un bar dans l'aperçu de la carte, en % de la largeur et de la hauteur
 * (même projection que la vraie carte, sans aucun téléchargement).
 */
export function previewPosition(latitude: number, longitude: number): { x: number; y: number } {
  const [west, south, east, north] = EUROPE_BOUNDS;
  const clamp = (v: number) => Math.min(100, Math.max(0, v));
  const x = ((longitude - west) / (east - west)) * 100;
  const y =
    ((mercatorY(north) - mercatorY(latitude)) / (mercatorY(north) - mercatorY(south))) * 100;
  return { x: clamp(x), y: clamp(y) };
}

/** Message d'erreur des filtres, ou null s'ils sont valides. */
export function filtersError({ from, to }: MapFilters): string | null {
  return from && to && to < from ? "La date de fin précède la date de début." : null;
}

export function venuesParams({ city, from, to }: MapFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (city.trim()) params.set("city", city.trim());
  if (from) params.set("has_tournament_between_from", from);
  if (to) params.set("has_tournament_between_to", to);
  return params;
}

/** Parcourt toutes les pages de /venues/ (la carte doit montrer tous les bars). */
export async function fetchAllVenues(filters: MapFilters): Promise<Venue[]> {
  const venues: Venue[] = [];
  for (let page = 1; ; page++) {
    const params = venuesParams(filters);
    params.set("page", String(page));
    const data = await api<Paginated<Venue>>(`venues?${params}`);
    venues.push(...data.results);
    if (!data.next) return venues;
  }
}

/** Bars géolocalisés (les autres restent dans la liste mais pas sur la carte). */
export function toPoints(venues: Venue[]): MapPoint[] {
  return venues.flatMap((v) => {
    if (v.latitude === null || v.longitude === null) return [];
    const latitude = Number(v.latitude);
    const longitude = Number(v.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
    return [
      { slug: v.slug, name: v.name, latitude, longitude, upcoming: v.upcoming_tournaments ?? 0 },
    ];
  });
}

/** Prochains tournois : en cours, ou publiés et pas encore commencés, triés par date (API). */
export function upcomingTournaments(slug: string) {
  const params = new URLSearchParams({ venue__slug: slug, upcoming: "true" });
  return api<Paginated<Tournament>>(`tournaments?${params}`);
}
