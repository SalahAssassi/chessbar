import { describe, expect, it } from '@jest/globals';

import {
  availableActions,
  buildTournament,
  canGenerateNextRound,
  canOrganize,
  EMPTY_DRAFT,
  filterVenues,
  parisDateTimeToIso,
  parseEuros,
  pendingGames,
} from './organizer';
import type { Round, Tournament } from './types';

function tournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 1,
    slug: 'blitz',
    title: 'Blitz',
    description: '',
    cover: null,
    venue: {
      id: 1,
      slug: 'le-fou',
      name: 'Le Fou',
      city: 'Lyon',
      address: '',
      latitude: null,
      longitude: null,
    },
    starts_at: '2026-12-20T18:00:00Z',
    registration_deadline: null,
    max_players: 16,
    spots_left: 10,
    registration_open: true,
    ticket_price_cents: 500,
    time_control: '5+3',
    format: 'swiss',
    swiss_rounds: 3,
    status: 'published',
    venue_approved: true,
    final: null,
    ...overrides,
  };
}

function round(number: number, complete: boolean): Round {
  return {
    number,
    is_complete: complete,
    games: [
      {
        id: number * 10,
        board: 1,
        white: 1,
        white_name: 'A',
        black: 2,
        black_name: 'B',
        result: complete ? '1-0' : '',
      },
      {
        id: number * 10 + 1,
        board: 2,
        white: 3,
        white_name: 'C',
        black: null,
        black_name: null,
        result: 'bye',
      },
    ],
  };
}

describe('droits et actions', () => {
  it('réserve l’organisation aux organisateurs, bars et administrateurs', () => {
    expect(canOrganize('organizer')).toBe(true);
    expect(canOrganize('venue_owner')).toBe(true);
    expect(canOrganize('admin')).toBe(true);
    expect(canOrganize('player')).toBe(false);
    expect(canOrganize('coach')).toBe(false);
    expect(canOrganize(undefined)).toBe(false);
  });

  it('ne propose de publier qu’après l’accord du bar', () => {
    expect(availableActions(tournament({ status: 'draft', venue_approved: false }))).toEqual([
      'cancel',
    ]);
    expect(availableActions(tournament({ status: 'draft' }))).toEqual(['publish', 'cancel']);
    expect(availableActions(tournament({ status: 'published' }))).toEqual(['start', 'cancel']);
    expect(availableActions(tournament({ status: 'ongoing' }))).toEqual([]);
    expect(availableActions(tournament({ status: 'finished' }))).toEqual([]);
  });
});

describe('rondes', () => {
  it('propose la ronde suivante en suisse quand la dernière est complète', () => {
    expect(canGenerateNextRound(tournament(), [round(1, true)])).toBe(true);
    expect(canGenerateNextRound(tournament(), [round(1, false)])).toBe(false);
    expect(
      canGenerateNextRound(tournament(), [round(1, true), round(2, true), round(3, true)]),
    ).toBe(false);
    expect(canGenerateNextRound(tournament({ format: 'round_robin' }), [round(1, true)])).toBe(
      false,
    );
    expect(canGenerateNextRound(tournament(), [])).toBe(false);
  });

  it('compte les parties sans résultat, sans les exempts', () => {
    expect(pendingGames(round(1, false))).toBe(1);
    expect(pendingGames(round(1, true))).toBe(0);
  });
});

describe('montants et dates', () => {
  it('convertit les euros en centimes', () => {
    expect(parseEuros('5')).toBe(500);
    expect(parseEuros('4,50 €')).toBe(450);
    expect(parseEuros('0')).toBe(0);
    expect(parseEuros('4,555')).toBeNull();
    expect(parseEuros('-3')).toBeNull();
    expect(parseEuros('abc')).toBeNull();
  });

  it('lit la date à l’heure de Paris, hiver comme été', () => {
    expect(parisDateTimeToIso('24/12/2026', '19:30')).toBe('2026-12-24T18:30:00.000Z');
    expect(parisDateTimeToIso('1/7/2026', '19h30')).toBe('2026-07-01T17:30:00.000Z');
  });

  it('refuse une date ou une heure impossible', () => {
    expect(parisDateTimeToIso('31/02/2026', '19:30')).toBeNull();
    expect(parisDateTimeToIso('24/13/2026', '19:30')).toBeNull();
    expect(parisDateTimeToIso('24/12/2026', '25:00')).toBeNull();
    expect(parisDateTimeToIso('2026-12-24', '19:30')).toBeNull();
  });
});

describe('création d’un tournoi', () => {
  it('prépare un brouillon complet', () => {
    const { errors, json } = buildTournament({
      ...EMPTY_DRAFT,
      title: ' Blitz du mardi ',
      venueId: 4,
      date: '24/12/2026',
      time: '19:30',
      price: '4,50',
    });
    expect(errors).toEqual({});
    expect(json).toMatchObject({
      title: 'Blitz du mardi',
      venue_id: 4,
      starts_at: '2026-12-24T18:30:00.000Z',
      max_players: 16,
      ticket_price_cents: 450,
      format: 'auto',
      status: 'draft',
    });
  });

  it('signale chaque champ manquant ou invalide', () => {
    const { errors, json } = buildTournament({ ...EMPTY_DRAFT, maxPlayers: '1', price: 'x' });
    expect(json).toBeUndefined();
    expect(Object.keys(errors).sort()).toEqual(['date', 'maxPlayers', 'price', 'title', 'venueId']);
  });

  it('vérifie le nombre de rondes seulement en système suisse', () => {
    const base = { ...EMPTY_DRAFT, title: 'T', venueId: 1, date: '24/12/2026', time: '19:30' };
    expect(buildTournament({ ...base, swissRounds: '40' }).errors).toEqual({});
    expect(
      buildTournament({ ...base, format: 'swiss', swissRounds: '40' }).errors.swissRounds,
    ).toBe('Entre 1 et 15 rondes.');
  });
});

describe('choix du bar', () => {
  const venues = [
    { name: 'Le Fou du Roi', city: 'Lyon' },
    { name: 'La Tour', city: 'Saint-Étienne' },
    { name: 'Le Cavalier', city: 'Paris' },
  ];

  it('cherche dans le nom et la ville, sans accents ni majuscules', () => {
    expect(filterVenues(venues, 'etienne').map((v) => v.name)).toEqual(['La Tour']);
    expect(filterVenues(venues, 'FOU').map((v) => v.name)).toEqual(['Le Fou du Roi']);
  });

  it('limite le nombre de résultats', () => {
    expect(filterVenues(venues, '', 2)).toHaveLength(2);
  });
});
