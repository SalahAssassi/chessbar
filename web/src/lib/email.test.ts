import { describe, expect, it } from "vitest";

import { EMAIL_INPUT, emailSchema, normalizeEmail, passwordInput } from "./email";

describe("email insensible à la casse", () => {
  it("normalise comme l'API", () => {
    expect(normalizeEmail("  Simo@Test.MA  ")).toBe("simo@test.ma");
  });

  it("le formulaire accepte les espaces et envoie l'email en minuscules", () => {
    expect(emailSchema.parse("  Simo@Test.MA  ")).toBe("simo@test.ma");
    expect(emailSchema.safeParse("pas-un-email").success).toBe(false);
  });

  it("aucune majuscule ni correction automatique sur les champs", () => {
    expect(EMAIL_INPUT).toMatchObject({
      type: "email",
      autoCapitalize: "none",
      autoCorrect: "off",
      spellCheck: false,
    });
    expect(passwordInput(false)).toMatchObject({
      type: "password",
      autoComplete: "current-password",
      autoCapitalize: "none",
    });
    expect(passwordInput(true).autoComplete).toBe("new-password");
  });
});
