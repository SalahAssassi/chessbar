import { describe, expect, it } from '@jest/globals';

import { finalTitle, groupBySeason, isPublicId, leaderboardQuery, seasonOptions } from './rankings';
import type { SeasonFinal } from './types';

function final(id: number, season_name: string, kind: SeasonFinal['kind'] = 'city_championship') {
  return {
    id,
    kind,
    kind_label: '',
    city: 'Lyon',
    season: 1,
    season_name,
    tournament: {
      slug: `t-${id}`,
      title: '',
      starts_at: '2026-12-20T18:00:00Z',
      status: 'published',
      ticket_price_cents: 0,
      venue_name: 'Le Fou',
      venue_city: 'Lyon',
    },
    winner: null,
    qualifiers_count: 12,
  } satisfies SeasonFinal;
}

describe('classement', () => {
  it('propose la saison en cours, le général puis les saisons passées', () => {
    const options = seasonOptions([
      { id: 3, name: 'Été 2026', starts_on: '2026-07-01', ends_on: '2026-12-31' },
    ]);
    expect(options.map((o) => o.value)).toEqual(['current', '', '3']);
  });

  it('construit la même requête que le site', () => {
    expect(leaderboardQuery('current', '  Lyon ', 2)).toBe(
      'ratings/leaderboard?page=2&season=current&city=Lyon',
    );
    expect(leaderboardQuery('', '', 1)).toBe('ratings/leaderboard?page=1');
  });

  it('refuse un identifiant de joueur mal formé', () => {
    expect(isPublicId('0f8fad5b-d9cb-469f-a165-70867728950e')).toBe(true);
    expect(isPublicId('../accounts/me')).toBe(false);
    expect(isPublicId(undefined)).toBe(false);
  });
});

describe('phases finales', () => {
  it('nomme le championnat de ville et le Tournoi des Légendes', () => {
    expect(finalTitle({ kind: 'city_championship', city: 'Lyon' })).toBe('Championnat de Lyon');
    expect(finalTitle({ kind: 'legends', city: '' })).toBe('Tournoi des Légendes');
  });

  it('regroupe par saison sans changer l’ordre', () => {
    const groups = groupBySeason([
      final(1, 'Été 2026'),
      final(2, 'Été 2026'),
      final(3, 'Hiver 2026'),
    ]);
    expect(groups.map((g) => [g.title, g.data.map((f) => f.id)])).toEqual([
      ['Été 2026', [1, 2]],
      ['Hiver 2026', [3]],
    ]);
  });
});
