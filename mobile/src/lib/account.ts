/** Profil et compte : préparation des formulaires, pages légales (miroir de /espace/profil du site). */

import type { Me } from './types';

export type ProfileForm = Pick<Me, 'first_name' | 'last_name' | 'city' | 'phone'>;

export function profileForm(me: Me): ProfileForm {
  return { first_name: me.first_name, last_name: me.last_name, city: me.city, phone: me.phone };
}

/** Données envoyées à PATCH accounts/me : champs sans espaces superflus. */
export function profilePayload(form: ProfileForm): ProfileForm {
  return {
    first_name: form.first_name.trim(),
    last_name: form.last_name.trim(),
    city: form.city.trim(),
    phone: form.phone.trim(),
  };
}

/** Vrai si le formulaire diffère du profil enregistré (bouton « Enregistrer » actif). */
export function profileChanged(me: Me, form: ProfileForm): boolean {
  const next = profilePayload(form);
  return (Object.keys(next) as (keyof ProfileForm)[]).some((key) => next[key] !== me[key]);
}

export type PasswordErrors = { current_password?: string; new_password?: string };

/**
 * Vérifications faites avant l'envoi. Les règles de solidité du mot de passe restent
 * celles du serveur : son message s'affiche sous le champ.
 */
export function checkPasswordChange(current: string, next: string): PasswordErrors {
  const errors: PasswordErrors = {};
  if (!current) errors.current_password = 'Indique ton mot de passe actuel.';
  if (!next) errors.new_password = 'Indique ton nouveau mot de passe.';
  else if (next === current) errors.new_password = "Choisis un mot de passe différent de l'actuel.";
  return errors;
}

/** Pages légales du site, ouvertes dans le navigateur intégré. */
export const LEGAL_PAGES = [
  { label: "Conditions générales d'utilisation et de vente", path: 'cgu' },
  { label: 'Politique de confidentialité', path: 'confidentialite' },
  { label: 'Mentions légales', path: 'mentions-legales' },
] as const;
