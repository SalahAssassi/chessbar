import { describe, expect, it } from '@jest/globals';

import { euros, formatPoints, plural, priceLabel } from './format';
import { isStripeUrl } from './stripe';
import { bookingView, groupByDay, spotsLabel, tournamentsQuery } from './tournaments';
import type { Tournament } from './types';

function tournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
    id: 1,
    slug: 'blitz-du-mardi',
    title: 'Blitz du mardi',
    description: '',
    cover: null,
    venue: {
      id: 1,
      slug: 'le-fou-du-roi',
      name: 'Le Fou du Roi',
      city: 'Paris',
      address: '12 rue Oberkampf',
      latitude: null,
      longitude: null,
    },
    starts_at: '2026-12-01T19:00:00Z',
    registration_deadline: null,
    max_players: 12,
    spots_left: 8,
    registration_open: true,
    ticket_price_cents: 500,
    time_control: '5+3',
    format: 'auto',
    swiss_rounds: 0,
    status: 'published',
    venue_approved: true,
    final: null,
    ...overrides,
  };
}

const base = {
  signedIn: true,
  registration: null,
  tickets: 0,
  subscriptionRemaining: 0,
};

describe('formats', () => {
  it('affiche les montants en euros à la française', () => {
    expect(euros(1599).replace(/\s/g, ' ')).toBe('15,99 €');
    expect(priceLabel(0)).toBe('Gratuit');
    expect(plural(1, 'place')).toBe('1 place');
    expect(plural(3, 'place')).toBe('3 places');
    expect(formatPoints(2.5)).toBe('2,5');
    expect(formatPoints(3)).toBe('3');
  });
});

describe('liste des tournois', () => {
  const now = new Date('2026-11-30T12:00:00Z');

  it('demande les tournois publiés à venir, filtrés par ville et période', () => {
    const url = tournamentsQuery(' Paris ', '7', 2, now);
    const params = new URLSearchParams(url.split('?')[1]);
    expect(url.startsWith('tournaments?')).toBe(true);
    expect(params.get('status')).toBe('published');
    expect(params.get('starts_at__gte')).toBe(now.toISOString());
    expect(params.get('starts_at__lte')).toBe('2026-12-07T12:00:00.000Z');
    expect(params.get('venue__city__iexact')).toBe('Paris');
    expect(params.get('page')).toBe('2');
  });

  it('sans ville ni période, ne filtre que les tournois à venir', () => {
    const params = new URLSearchParams(tournamentsQuery('', '', 1, now).split('?')[1]);
    expect(params.has('venue__city__iexact')).toBe(false);
    expect(params.has('starts_at__lte')).toBe(false);
  });

  it('regroupe par jour à l’heure de Paris', () => {
    const sections = groupByDay([
      tournament({ slug: 'a', starts_at: '2026-12-01T19:00:00Z' }),
      // 23 h 30 UTC = 0 h 30 le lendemain à Paris
      tournament({ slug: 'b', starts_at: '2026-12-01T23:30:00Z' }),
      tournament({ slug: 'c', starts_at: '2026-12-02T18:00:00Z' }),
    ]);
    expect(sections.map((s) => s.data.map((t) => t.slug))).toEqual([['a'], ['b', 'c']]);
    expect(sections[0].title).toBe('mardi 1 décembre');
  });

  it('annonce les places libres ou complet', () => {
    expect(spotsLabel(tournament({ spots_left: 1 }))).toBe('1 place libre');
    expect(spotsLabel(tournament({ spots_left: 0 }))).toBe('Complet');
    expect(spotsLabel(tournament({ status: 'finished' }))).toBeNull();
  });
});

describe('bloc de réservation', () => {
  it('propose la carte, puis un ticket et l’abonnement s’il en reste', () => {
    expect(
      bookingView({ ...base, tournament: tournament(), tickets: 2, subscriptionRemaining: 1 }),
    ).toEqual({ kind: 'paid', price: 500, tickets: 2, subscriptionRemaining: 1 });
  });

  it('inscription gratuite, ou offerte au tenant du titre', () => {
    expect(bookingView({ ...base, tournament: tournament({ ticket_price_cents: 0 }) })).toEqual({
      kind: 'free',
      offered: false,
    });
    const final = { id: 1, kind: 'legends' as const, kind_label: 'Légendes', city: 'Paris' };
    expect(
      bookingView({
        ...base,
        tournament: tournament({ final }),
        qualification: { free_entry: true },
      }),
    ).toEqual({ kind: 'free', offered: true });
  });

  it('refuse les non-qualifiés d’une phase finale', () => {
    const final = {
      id: 1,
      kind: 'city_championship' as const,
      kind_label: 'Championnat',
      city: 'Paris',
    };
    expect(
      bookingView({ ...base, tournament: tournament({ final }), qualification: null }).kind,
    ).toBe('not_qualified');
  });

  it('invite à se connecter, sauf si les inscriptions sont fermées', () => {
    expect(bookingView({ ...base, signedIn: false, tournament: tournament() }).kind).toBe(
      'sign_in',
    );
    expect(
      bookingView({
        ...base,
        signedIn: false,
        tournament: tournament({ registration_open: false, spots_left: 0 }),
      }),
    ).toEqual({ kind: 'closed', message: 'Ce tournoi est complet.' });
    expect(bookingView({ ...base, tournament: tournament({ status: 'cancelled' }) })).toEqual({
      kind: 'closed',
      message: 'Ce tournoi a été annulé.',
    });
  });

  it('montre l’inscription confirmée (désinscription seulement avant le début)', () => {
    const registration = {
      status: 'confirmed' as const,
      payment_method: 'ticket' as const,
      created_at: '',
    };
    expect(bookingView({ ...base, tournament: tournament(), registration })).toEqual({
      kind: 'confirmed',
      method: 'ticket',
      canUnregister: true,
    });
    expect(
      bookingView({ ...base, tournament: tournament({ status: 'ongoing' }), registration }),
    ).toMatchObject({ canUnregister: false });
  });

  it('signale un paiement en attente de confirmation', () => {
    const registration = {
      status: 'pending_payment' as const,
      payment_method: 'card' as const,
      created_at: '',
    };
    expect(bookingView({ ...base, tournament: tournament(), registration }).kind).toBe(
      'pending_payment',
    );
  });
});

describe('liens de paiement', () => {
  it('n’ouvre que les pages Stripe en HTTPS', () => {
    expect(isStripeUrl('https://checkout.stripe.com/c/pay/cs_test_123')).toBe(true);
    expect(isStripeUrl('http://checkout.stripe.com/c/pay')).toBe(false);
    expect(isStripeUrl('https://checkout.stripe.com.evil.example/pay')).toBe(false);
    expect(isStripeUrl('pas une url')).toBe(false);
  });
});
