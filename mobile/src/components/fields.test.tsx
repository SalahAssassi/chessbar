import { describe, expect, it, jest } from '@jest/globals';
import { render, screen } from '@testing-library/react-native';

import { EmailField, PasswordField } from './ui';

// auth.tsx importe le trousseau : simulé ici, il n'est pas utilisé par normalizeEmail
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

// eslint-disable-next-line import/first -- après la simulation du trousseau
import { normalizeEmail } from '@/lib/auth';

describe('champ email', () => {
  it('désactive majuscule et correction automatiques, clavier email', async () => {
    await render(<EmailField value="" onChangeText={() => {}} />);
    const input = screen.getByLabelText('Email');
    expect(input.props).toMatchObject({
      autoCapitalize: 'none',
      autoCorrect: false,
      keyboardType: 'email-address',
      autoComplete: 'email',
      textContentType: 'emailAddress',
    });
  });

  it('ne laisse pas un écran réactiver la majuscule automatique', async () => {
    await render(<EmailField value="" onChangeText={() => {}} autoCapitalize="sentences" />);
    expect(screen.getByLabelText('Email').props.autoCapitalize).toBe('none');
  });
});

describe('champ mot de passe', () => {
  it('masque la saisie, sans majuscule ni correction', async () => {
    await render(<PasswordField value="" onChangeText={() => {}} />);
    expect(screen.getByLabelText('Mot de passe').props).toMatchObject({
      secureTextEntry: true,
      autoCapitalize: 'none',
      autoCorrect: false,
      textContentType: 'password',
    });
  });

  it('propose un nouveau mot de passe à l’inscription', async () => {
    await render(<PasswordField isNew value="" onChangeText={() => {}} />);
    expect(screen.getByLabelText('Mot de passe').props.textContentType).toBe('newPassword');
  });
});

describe('normalisation de l’email avant envoi', () => {
  it('retire les espaces et passe en minuscules', () => {
    expect(normalizeEmail('  Simo@Test.MA  ')).toBe('simo@test.ma');
  });
});
