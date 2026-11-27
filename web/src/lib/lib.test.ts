import { describe, expect, it } from "vitest";

import { ApiError, parseError } from "./api";
import { euros, plural } from "./format";
import { safeNext } from "./navigation";
import { isSameOrigin } from "./server/session";

describe("safeNext", () => {
  it("garde les chemins internes", () => {
    expect(safeNext("/tournois/blitz?paiement=ok")).toBe("/tournois/blitz?paiement=ok");
  });
  it("refuse les redirections externes", () => {
    for (const value of ["https://evil.example", "//evil.example", "/\\evil.example", "", null]) {
      expect(safeNext(value)).toBe("/espace");
    }
  });
});

describe("isSameOrigin", () => {
  const req = (headers: Record<string, string>) =>
    new Request("http://localhost:3000/api/x", { method: "POST", headers });

  it("accepte une requête du même site", () => {
    expect(isSameOrigin(req({ origin: "http://localhost:3000", host: "localhost:3000" }))).toBe(
      true,
    );
  });
  it("refuse une autre origine ou une origine absente", () => {
    expect(isSameOrigin(req({ origin: "https://evil.example", host: "localhost:3000" }))).toBe(
      false,
    );
    expect(isSameOrigin(req({ host: "localhost:3000" }))).toBe(false);
  });
});

describe("parseError", () => {
  it("lit le format d'erreur de l'API", async () => {
    const res = Response.json(
      { detail: "Données invalides.", errors: { email: ["Adresse invalide."] } },
      { status: 400 },
    );
    const error = await parseError(res);
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toBe("Données invalides.");
    expect(error.field("email")).toBe("Adresse invalide.");
  });
  it("reste lisible sans corps JSON", async () => {
    const error = await parseError(new Response("<html>", { status: 429 }));
    expect(error.message).toBe("Trop de tentatives.");
  });
});

describe("format", () => {
  it("affiche les centimes en euros", () => {
    expect(euros(1599).replace(/\s/g, " ")).toBe("15,99 €");
    expect(plural(1, "place")).toBe("1 place");
    expect(plural(3, "place")).toBe("3 places");
  });
});

describe("saisie de montants", () => {
  it("convertit les euros en centimes", async () => {
    const { parseEuros } = await import("./format");
    expect(parseEuros("5")).toBe(500);
    expect(parseEuros("5,5")).toBe(550);
    expect(parseEuros("12.99 €")).toBe(1299);
    expect(parseEuros("1 000,00")).toBe(100000);
    for (const bad of ["", "abc", "-3", "5,999", "5,"]) expect(parseEuros(bad)).toBeNull();
  });
});

describe("heure de Paris", () => {
  it("interprète la saisie à l'heure de Paris, été comme hiver", async () => {
    const { parisInputToIso, toParisInput } = await import("./format");
    expect(parisInputToIso("2027-06-20T19:30")).toBe("2027-06-20T17:30:00.000Z"); // UTC+2
    expect(parisInputToIso("2027-01-15T19:30")).toBe("2027-01-15T18:30:00.000Z"); // UTC+1
    expect(toParisInput("2027-06-20T17:30:00Z")).toBe("2027-06-20T19:30");
    expect(() => parisInputToIso("20/06/2027")).toThrow();
  });
});
