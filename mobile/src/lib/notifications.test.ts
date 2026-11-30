import { describe, expect, it } from '@jest/globals';

import { badgeText, destinationFor } from './notifications';

describe('liens des notifications', () => {
  it('ouvre l’écran de l’app correspondant', () => {
    expect(destinationFor('tournois/blitz-du-mardi')).toEqual({
      pathname: '/tournois/[slug]',
      params: { slug: 'blitz-du-mardi' },
    });
    expect(destinationFor('/academie/finales/')).toEqual({
      pathname: '/academie/[slug]',
      params: { slug: 'finales' },
    });
    expect(destinationFor('tournois')).toEqual({ pathname: '/tournois' });
    expect(destinationFor('carte')).toEqual({ pathname: '/carte' });
    expect(destinationFor('tarifs')).toEqual({ pathname: '/offres' });
    expect(destinationFor('espace/abonnement')).toEqual({ pathname: '/compte' });
    expect(destinationFor('espace/fidelite')).toEqual({ pathname: '/fidelite' });
  });

  it('laisse au site ce que l’app ne montre pas', () => {
    expect(destinationFor('https://chessbar.fr/promo')).toEqual({
      web: 'https://chessbar.fr/promo',
    });
    expect(destinationFor('championnats/3')).toEqual({ web: 'championnats/3' });
    expect(destinationFor('tournois/x/rondes')).toEqual({ web: 'tournois/x/rondes' });
    expect(destinationFor('  ')).toBeNull();
  });

  it('badge de l’onglet', () => {
    expect(badgeText(0)).toBeUndefined();
    expect(badgeText(3)).toBe('3');
    expect(badgeText(12)).toBe('9+');
  });
});
