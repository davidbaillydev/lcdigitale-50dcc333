import { describe, expect, it } from "vitest";
import { attributeOfferUsage, rate } from "@/lib/campaign-stats";

describe("utilisations d'offres par campagne", () => {
  const campaigns = [
    { id: "a", offerId: "promo", createdAt: "2026-01-01T10:00:00Z" },
    { id: "b", offerId: "promo", createdAt: "2026-02-01T10:00:00Z" },
    { id: "c", offerId: null, createdAt: "2026-01-05T10:00:00Z" },
  ];
  it("attribue chaque commande à la dernière campagne de la même offre envoyée avant elle", () => {
    const r = attributeOfferUsage(campaigns, [
      { promoCode: "AUTO-promo", createdAt: "2026-01-10T12:00:00Z", total: 20, discount: 2 },
      { promoCode: "AUTO-promo", createdAt: "2026-02-03T12:00:00Z", total: 30, discount: 3 },
      { promoCode: "AUTO-promo", createdAt: "2025-12-31T12:00:00Z", total: 99, discount: 9 },
      { promoCode: "AUTO-autre", createdAt: "2026-02-03T12:00:00Z", total: 50, discount: 5 },
      { promoCode: "CODE10", createdAt: "2026-02-03T12:00:00Z", total: 50, discount: 5 },
    ]);
    expect(r["a"]).toEqual({ orders: 1, revenue: 20, discount: 2 });
    expect(r["b"]).toEqual({ orders: 1, revenue: 30, discount: 3 });
    expect(r["c"]).toEqual({ orders: 0, revenue: 0, discount: 0 });
  });
  it("calcule un taux sans diviser par zéro", () => {
    expect(rate(25, 200)).toBe(12.5);
    expect(rate(3, 0)).toBeNull();
  });
});
