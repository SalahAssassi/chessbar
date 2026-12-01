import { describe, expect, it } from '@jest/globals';

import { checkPasswordChange, profileChanged, profileForm, profilePayload } from './account';
import type { Me } from './types';

const me: Me = {
  id: 1,
  public_id: 'abc',
  email: 'test@example.com',
  first_name: 'Ana',
  last_name: 'Martin',
  city: 'Lyon',
  phone: '',
  avatar: null,
  role: 'player',
  marketing_opt_in: false,
  accepted_terms_at: null,
  date_joined: '2026-01-01T00:00:00Z',
};

describe('profil', () => {
  it('reprend les coordonnées du compte', () => {
    expect(profileForm(me)).toEqual({
      first_name: 'Ana',
      last_name: 'Martin',
      city: 'Lyon',
      phone: '',
    });
  });

  it('retire les espaces superflus avant l’envoi', () => {
    expect(profilePayload({ ...profileForm(me), city: '  Paris ' }).city).toBe('Paris');
  });

  it('ne signale un changement que si une valeur diffère vraiment', () => {
    expect(profileChanged(me, profileForm(me))).toBe(false);
    expect(profileChanged(me, { ...profileForm(me), first_name: 'Ana ' })).toBe(false);
    expect(profileChanged(me, { ...profileForm(me), phone: '0600000000' })).toBe(true);
  });
});

describe('changement de mot de passe', () => {
  it('accepte deux mots de passe remplis et différents', () => {
    expect(checkPasswordChange('ancien-mdp', 'nouveau-mdp')).toEqual({});
  });

  it('exige les deux champs', () => {
    expect(checkPasswordChange('', '')).toEqual({
      current_password: 'Indique ton mot de passe actuel.',
      new_password: 'Indique ton nouveau mot de passe.',
    });
  });

  it('refuse un nouveau mot de passe identique à l’ancien', () => {
    expect(checkPasswordChange('meme', 'meme').new_password).toBe(
      "Choisis un mot de passe différent de l'actuel.",
    );
  });
});
