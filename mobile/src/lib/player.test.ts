import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { eloChart, freeTicketProgress, pct, splitRegistrations } from './player';
import type { RegistrationWithTournament, Tournament } from './types';

// --- Paiement : seules les pages Stripe sont ouvertes -----------------------------------------
const mockApi = jest.fn<(path: string, options?: unknown) => Promise<unknown>>();
const mockOpenBrowser = jest.fn<(url: string) => Promise<unknown>>();
jest.mock('./api', () => {
  const actual = jest.requireActual<typeof import('./api')>('./api');
  return { ...actual, api: (path: string, options?: unknown) => mockApi(path, options) };
});
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (url: string) => mockOpenBrowser(url) }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

// eslint-disable-next-line import/first -- après les simulations
import { openCheckout } from './checkout';

function registration(
  slug: string,
  startsAt: string,
  status: Tournament['status'] = 'published',
): RegistrationWithTournament {
  return {
    status: 'confirmed',
    payment_method: 'ticket',
    created_at: '',
    tournament: { slug, starts_at: startsAt, status } as Tournament,
  };
}

describe('espace joueur', () => {
  it('sépare tournois à venir et historique comme le site', () => {
    const now = Date.parse('2026-12-01T12:00:00Z');
    const { upcoming, past } = splitRegistrations(
      [
        registration('demain', '2026-12-02T19:00:00Z'),
        registration('hier', '2026-11-30T19:00:00Z'),
        registration('annule', '2026-12-10T19:00:00Z', 'cancelled'),
        registration('fini', '2026-12-05T19:00:00Z', 'finished'),
      ],
      now,
    );
    expect(upcoming.map((r) => r.tournament.slug)).toEqual(['demain']);
    expect(past.map((r) => r.tournament.slug)).toEqual(['hier', 'annule', 'fini']);
  });

  it('progression vers le ticket offert et pourcentages à la française', () => {
    expect(freeTicketProgress(10)).toBe(0);
    expect(freeTicketProgress(3)).toBeCloseTo(0.7);
    expect(freeTicketProgress(0)).toBe(1);
    expect(freeTicketProgress(14)).toBe(0);
    expect(pct(58.3)).toBe('58,3 %');
  });

  it('place la courbe Elo dans le cadre, le meilleur classement en haut', () => {
    const { points, min, max } = eloChart(
      [
        { played_at: '2026-11-01', rating: 1200 },
        { played_at: '2026-11-08', rating: 1250 },
        { played_at: '2026-11-15', rating: 1225 },
      ],
      300,
      100,
      { top: 0, right: 0, bottom: 0, left: 0 },
    );
    expect([min, max]).toEqual([1190, 1260]);
    expect(points.map((p) => p.x)).toEqual([0, 150, 300]);
    expect(points[1].y).toBeLessThan(points[2].y);
    expect(points[0].y).toBeGreaterThan(points[2].y);
    expect(eloChart([], 300, 100).points).toEqual([]);
  });
});

describe('paiement Stripe', () => {
  beforeEach(() => {
    mockApi.mockReset();
    mockOpenBrowser.mockReset();
  });

  it('ouvre la page Stripe renvoyée par l’API', async () => {
    mockApi.mockResolvedValue({ checkout_url: 'https://checkout.stripe.com/c/pay/cs_test' });
    await openCheckout('ticketing/packs/1/checkout');
    expect(mockApi).toHaveBeenCalledWith('ticketing/packs/1/checkout', { method: 'POST' });
    expect(mockOpenBrowser).toHaveBeenCalledWith('https://checkout.stripe.com/c/pay/cs_test');
  });

  it('refuse un lien qui n’est pas une page Stripe', async () => {
    mockApi.mockResolvedValue({ checkout_url: 'https://checkout.stripe.com.exemple.fr/pay' });
    await expect(openCheckout('ticketing/packs/1/checkout')).rejects.toThrow(
      'Lien de paiement invalide.',
    );
    expect(mockOpenBrowser).not.toHaveBeenCalled();
  });
});
