import { z } from "zod";

/** Même normalisation que l'API : sans espaces et en minuscules (« Simo@Test.MA » = « simo@test.ma »). */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Email de formulaire : les espaces autour sont tolérés, la valeur envoyée est normalisée. */
export const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Adresse email invalide."));

/** Attributs des champs email : ni majuscule ni correction automatiques sur mobile. */
export const EMAIL_INPUT = {
  type: "email",
  inputMode: "email",
  autoComplete: "email",
  autoCapitalize: "none",
  autoCorrect: "off",
  spellCheck: false,
} as const;

/** Attributs des champs mot de passe (le gestionnaire de mots de passe reste proposé). */
export function passwordInput(isNew: boolean) {
  return {
    type: "password",
    autoComplete: isNew ? "new-password" : "current-password",
    autoCapitalize: "none",
    autoCorrect: "off",
    spellCheck: false,
  } as const;
}
