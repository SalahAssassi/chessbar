import { describe, expect, it } from '@jest/globals';

import { buildIndex, clustersFor, regionToZoom, zoomToDelta } from './clusters';
import {
  distanceKm,
  EUROPE_REGION,
  formatDistance,
  sortByDistance,
  toPoints,
  type Venue,
  venuesParams,
} from './venues';

function venue(slug: string, city: string, coords: [string, string] | null, upcoming = 0): Venue {
  return {
    id: slug.length,
    slug,
    name: slug,
    city,
    address: '1 rue des Échecs',
    postal_code: '75000',
    description: '',
    website: '',
    latitude: coords?.[0] ?? null,
    longitude: coords?.[1] ?? null,
    upcoming_tournaments: upcoming,
  };
}

const PARIS_1 = venue('le-fou', 'Paris', ['48.860000', '2.350000'], 3);
const PARIS_2 = venue('la-dame', 'Paris', ['48.870000', '2.340000']);
const LYON = venue('la-tour', 'Lyon', ['45.760000', '4.830000'], 1);
const SANS_GPS = venue('sans-gps', 'Paris', null);

describe('requête des bars', () => {
  it('reprend les filtres de la carte du site : ville et période en jours de Paris', () => {
    const now = new Date('2026-11-30T23:30:00Z'); // déjà le 1er décembre à Paris
    const params = venuesParams(' Lyon ', '7', now);
    expect(params.get('city')).toBe('Lyon');
    expect(params.get('has_tournament_between_from')).toBe('2026-12-01');
    expect(params.get('has_tournament_between_to')).toBe('2026-12-08');
  });

  it('sans filtre, ne restreint rien', () => {
    expect(venuesParams('', '').toString()).toBe('');
  });
});

describe('points de la carte', () => {
  it('garde uniquement les bars géolocalisés', () => {
    expect(toPoints([PARIS_1, SANS_GPS]).map((p) => p.slug)).toEqual(['le-fou']);
    expect(toPoints([venue('faux', 'X', ['abc', '2'])])).toEqual([]);
  });

  it('regroupe les bars proches à l’échelle de l’Europe, les sépare en zoomant', () => {
    const index = buildIndex(toPoints([PARIS_1, PARIS_2, LYON]));
    // Europe entière : Paris et Lyon sont à quelques pixels, un seul groupe
    expect(clustersFor(index, EUROPE_REGION)).toEqual([
      expect.objectContaining({ kind: 'cluster', count: 3 }),
    ]);

    // France : les deux bars parisiens restent groupés, Lyon se détache
    const france = clustersFor(index, {
      latitude: 46.5,
      longitude: 2.5,
      latitudeDelta: 6,
      longitudeDelta: 8,
    });
    expect(france.find((m) => m.kind === 'cluster')).toMatchObject({ count: 2 });
    expect(france.find((m) => m.kind === 'bar')).toMatchObject({ id: 'la-tour' });

    // Quartier : chaque bar a son marqueur
    const zoomed = clustersFor(index, {
      latitude: 48.865,
      longitude: 2.345,
      latitudeDelta: 0.02,
      longitudeDelta: 0.02,
    });
    expect(
      zoomed
        .filter((m) => m.kind === 'bar')
        .map((m) => m.id)
        .sort(),
    ).toEqual(['la-dame', 'le-fou']);
  });

  it('convertit l’étendue visible en niveau de zoom et inversement', () => {
    expect(regionToZoom({ ...EUROPE_REGION, longitudeDelta: 360 })).toBe(0);
    expect(regionToZoom({ ...EUROPE_REGION, longitudeDelta: 0.7 })).toBe(9);
    expect(zoomToDelta(regionToZoom({ ...EUROPE_REGION, longitudeDelta: 45 }))).toBe(45);
  });
});

describe('autour de moi', () => {
  it('calcule les distances et les affiche simplement', () => {
    const km = distanceKm(
      { latitude: 48.86, longitude: 2.35 },
      { latitude: 45.76, longitude: 4.83 },
    );
    expect(km).toBeGreaterThan(385);
    expect(km).toBeLessThan(395);
    expect(formatDistance(0.85)).toBe('850 m');
    expect(formatDistance(4.26)).toBe('4,3 km');
    expect(formatDistance(391.4)).toBe('391 km');
  });

  it('trie du plus proche au plus loin, bars sans position à la fin', () => {
    const fromLyon = sortByDistance([SANS_GPS, PARIS_1, LYON], {
      latitude: 45.75,
      longitude: 4.84,
    });
    expect(fromLyon.map((r) => r.venue.slug)).toEqual(['la-tour', 'le-fou', 'sans-gps']);
    expect(fromLyon[2].distance).toBeNull();
  });

  it('sans position, garde l’ordre de l’API', () => {
    expect(sortByDistance([LYON, PARIS_1], null).map((r) => r.venue.slug)).toEqual([
      'la-tour',
      'le-fou',
    ]);
  });
});
