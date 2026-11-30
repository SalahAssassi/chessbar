import { describe, expect, it } from '@jest/globals';

import { shareMessage } from './referral';

describe('parrainage', () => {
  it('partage le code et le lien d’inscription', () => {
    const message = shareMessage({
      code: 'TBUL5L5H',
      link: 'https://chessbar.fr/inscription?parrain=TBUL5L5H',
    });
    expect(message).toContain('TBUL5L5H');
    expect(message).toContain('https://chessbar.fr/inscription?parrain=TBUL5L5H');
    expect(message.startsWith('Viens jouer aux échecs avec moi sur ChessBar')).toBe(true);
  });
});
