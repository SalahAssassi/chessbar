/** Bars partenaires pour la carte (même contrat d'API que la carte du site, web/src/app/carte/data.ts). */

import { api, type Paginated } from './api';
import type { Tournament, VenueRef } from './types';

export type Venue = VenueRef & {
  description: string;
  postal_code: string;
  website: string;
  /** Tournois à venir (publiés ou en cours), renseigné dans la liste des bars. */
  upcoming_tournaments?: number | null;
};

/** Point affichable sur la carte : uniquement les bars géolocalisés. */
export type MapPoint = {
  slug: string;
  name: string;
  city: string;
  latitude: number;
  longitude: number;
  upcoming: number;
};

export const MAP_PERIODS = [
  { value: '', label: 'Tous' },
  { value: '7', label: '7 jours' },
  { value: '30', label: '30 jours' },
] as const;

export type MapPeriod = (typeof MAP_PERIODS)[number]['value'];

/** Date « AAAA-MM-JJ » à l'heure de Paris (le filtre de l'API porte sur des jours). */
function parisDay(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(date);
}

/** Paramètres de /venues/ : ville, et bars ayant un tournoi dans la période choisie. */
export function venuesParams(city: string, period: MapPeriod, now = new Date()): URLSearchParams {
  const params = new URLSearchParams();
  if (city.trim()) params.set('city', city.trim());
  if (period) {
    const end = new Date(now);
    end.setDate(end.getDate() + Number(period));
    params.set('has_tournament_between_from', parisDay(now));
    params.set('has_tournament_between_to', parisDay(end));
  }
  return params;
}

/** Toutes les pages de /venues/ : la carte doit montrer tous les bars. */
export async function fetchAllVenues(city: string, period: MapPeriod): Promise<Venue[]> {
  const venues: Venue[] = [];
  for (let page = 1; ; page++) {
    const params = venuesParams(city, period);
    params.set('page', String(page));
    const data = await api<Paginated<Venue>>(`venues?${params}`, { auth: false });
    venues.push(...data.results);
    if (!data.next) return venues;
  }
}

/** Prochains tournois d'un bar : en cours, ou publiés et pas encore commencés (tri par l'API). */
export function upcomingTournaments(slug: string) {
  const params = new URLSearchParams({ venue__slug: slug, upcoming: 'true' });
  return api<Paginated<Tournament>>(`tournaments?${params}`, { auth: false });
}

/** Bars géolocalisés (les autres restent dans la liste mais pas sur la carte). */
export function toPoints(venues: Venue[]): MapPoint[] {
  return venues.flatMap((v) => {
    if (v.latitude === null || v.longitude === null) return [];
    const latitude = Number(v.latitude);
    const longitude = Number(v.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return [];
    return [
      {
        slug: v.slug,
        name: v.name,
        city: v.city,
        latitude,
        longitude,
        upcoming: v.upcoming_tournaments ?? 0,
      },
    ];
  });
}

export type Coordinates = { latitude: number; longitude: number };

/** Distance à vol d'oiseau en kilomètres (formule de haversine). */
export function distanceKm(a: Coordinates, b: Coordinates): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** « 850 m », « 12 km ». */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 100) * 10} m`;
  return `${km < 10 ? km.toFixed(1).replace('.', ',') : Math.round(km)} km`;
}

/**
 * Bars triés du plus proche au plus loin quand la position est connue ;
 * les bars sans coordonnées restent à la fin, dans l'ordre de l'API.
 */
export function sortByDistance(venues: Venue[], from: Coordinates | null) {
  const rows = venues.map((venue) => {
    const point = toPoints([venue])[0];
    return { venue, distance: from && point ? distanceKm(from, point) : null };
  });
  if (!from) return rows;
  return [...rows].sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
}

/** Europe entière (comme la carte du site : longitudes −25 → 45, latitudes 34 → 72). */
export const EUROPE_REGION = {
  latitude: 53,
  longitude: 10,
  latitudeDelta: 38,
  longitudeDelta: 70,
};

/** Région resserrée autour d'un point (bar choisi, « Autour de moi »). */
export function regionAround({ latitude, longitude }: Coordinates, delta = 0.4) {
  return { latitude, longitude, latitudeDelta: delta, longitudeDelta: delta };
}
