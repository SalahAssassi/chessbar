import { describe, expect, it } from '@jest/globals';

import { type CourseSummary, groupByLevel, hlsFromIframe, lessonIsOpen } from './academy';
import {
  boardSquares,
  gameFrom,
  isDarkSquare,
  legalTargets,
  replay,
  squareLabel,
  statusLabel,
  toFrenchSan,
  tryMove,
} from './board';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

function course(slug: string, level: CourseSummary['level']): CourseSummary {
  return {
    id: slug.length,
    slug,
    title: slug,
    summary: '',
    level,
    cover: null,
    price_cents: 0,
    coach_name: 'Magnus F.',
    venue: null,
    lessons_count: 2,
  };
}

describe('catalogue', () => {
  it('regroupe par niveau dans l’ordre de progression, sans section vide', () => {
    const sections = groupByLevel([
      course('finales', 'advanced'),
      course('regles', 'beginner'),
      course('ouvertures', 'beginner'),
    ]);
    expect(sections.map((s) => [s.title, s.data.map((c) => c.slug)])).toEqual([
      ['Débutant', ['regles', 'ouvertures']],
      ['Avancé', ['finales']],
    ]);
  });

  it('ouvre les leçons achetées et les aperçus gratuits seulement', () => {
    const lesson = {
      id: 1,
      title: 'Lucena',
      is_preview: false,
      has_video: true,
      has_pdf: false,
      positions_count: 1,
    };
    expect(lessonIsOpen({ has_access: false }, lesson)).toBe(false);
    expect(lessonIsOpen({ has_access: false }, { ...lesson, is_preview: true })).toBe(true);
    expect(lessonIsOpen({ has_access: true }, lesson)).toBe(true);
  });
});

describe('vidéo', () => {
  it('lit le flux HLS signé de Cloudflare Stream (même jeton)', () => {
    expect(hlsFromIframe('https://customer-abc123.cloudflarestream.com/eyJ.jeton/iframe')).toBe(
      'https://customer-abc123.cloudflarestream.com/eyJ.jeton/manifest/video.m3u8',
    );
  });

  it('refuse tout autre lien (le navigateur prend alors le relais)', () => {
    expect(hlsFromIframe(null)).toBeNull();
    expect(hlsFromIframe('http://customer-abc.cloudflarestream.com/t/iframe')).toBeNull();
    expect(hlsFromIframe('https://exemple.fr/t/iframe')).toBeNull();
    expect(hlsFromIframe('https://customer-abc.cloudflarestream.com/t/watch')).toBeNull();
    expect(hlsFromIframe('pas une url')).toBeNull();
  });
});

describe('échiquier', () => {
  it('affiche les cases du point de vue choisi, a1 foncée', () => {
    expect(boardSquares('white')[0][0]).toBe('a8');
    expect(boardSquares('white')[7][7]).toBe('h1');
    expect(boardSquares('black')[0][0]).toBe('h1');
    expect(isDarkSquare('a1')).toBe(true);
    expect(isDarkSquare('h1')).toBe(false);
  });

  it('ne propose et ne joue que des coups légaux', () => {
    const game = gameFrom(START)!;
    expect(legalTargets(game, 'e2').sort()).toEqual(['e3', 'e4']);
    expect(legalTargets(game, 'e7')).toEqual([]); // pas au trait
    expect(tryMove(game, 'e2', 'e5')).toBeNull();
    expect(tryMove(game, 'g1', 'f3')).toBe('Nf3');
    expect(game.fen()).toBe(START); // l'essai ne modifie pas la partie affichée
  });

  it('rejoue les coups, annonce l’état et parle français', () => {
    const mat = replay(START, ['f3', 'e5', 'g4', 'Qh4#'])!;
    expect(statusLabel(mat)).toBe('Échec et mat !');
    expect(statusLabel(gameFrom(START)!)).toBe('Trait aux blancs');
    expect(toFrenchSan('Nf3 Qh4# e8=Q Kxe2 Bb5 Rd1')).toBe('Cf3 Dh4# e8=D Rxe2 Fb5 Td1');
    expect(squareLabel(gameFrom(START)!, 'e1')).toBe('e1, roi blanc');
    expect(squareLabel(gameFrom(START)!, 'e4')).toBe('e4, vide');
    expect(gameFrom('pas une fen')).toBeNull();
  });
});
