import { describe, expect, it } from "vitest";

import { isStripeUrl as isStripeCheckout } from "@/lib/stripe";
import type { Tournament } from "@/lib/types";

import { groupByDay } from "./tournament-list";

const t = (slug: string, starts_at: string) => ({ slug, starts_at }) as Tournament;

describe("groupByDay", () => {
  it("regroupe par jour à l'heure de Paris, dans l'ordre", () => {
    const groups = groupByDay([
      t("a", "2027-03-10T18:00:00Z"),
      t("b", "2027-03-10T22:30:00Z"), // 23h30 à Paris : même jour
      t("c", "2027-03-10T23:30:00Z"), // 0h30 à Paris : jour suivant
    ]);
    expect(groups.map(([day, items]) => [day, items.map((i) => i.slug)])).toEqual([
      ["mercredi 10 mars", ["a", "b"]],
      ["jeudi 11 mars", ["c"]],
    ]);
  });
});

describe("isStripeUrl", () => {
  it("n'accepte que les pages Stripe en HTTPS", () => {
    expect(isStripeCheckout("https://checkout.stripe.com/c/pay/cs_test_1")).toBe(true);
    expect(isStripeCheckout("http://checkout.stripe.com/c/pay")).toBe(false);
    expect(isStripeCheckout("https://checkout.stripe.com.evil.example/x")).toBe(false);
    expect(isStripeCheckout("javascript:alert(1)")).toBe(false);
    expect(isStripeCheckout("https://connect.stripe.com/setup/e/acct_1/x")).toBe(true);
  });
});
