import { describe, expect, it } from "vitest";
import { bestAutoDiscount, inAutoWindow, type AutoDiscount } from "@/lib/promo";

// Mardi 2 décembre 2025, 15:00 à Paris (UTC+1)
const tue15 = new Date("2025-12-02T14:00:00Z");
const base: AutoDiscount = { id: "a", enabled: true, name: "Promo", kind: "percent", value: 10 };
const ctx = (o: Partial<Parameters<typeof bestAutoDiscount>[1]> = {}) => ({ subtotal: 40, mode: "pickup" as const, channel: "web" as const, now: tue15,
  lines: [{ id: "tacos", total: 30 }, { id: "tiramisu", total: 10 }], categoryIdOf: (id: string) => (id === "tiramisu" ? "desserts" : "plats"), ...o });

describe("remises automatiques", () => {
  it("montant minimum", () => {
    expect(bestAutoDiscount([{ ...base, minOrder: 30 }], ctx())?.discount).toBe(4);
    expect(bestAutoDiscount([{ ...base, minOrder: 50 }], ctx())).toBeNull();
  });
  it("mode de commande", () => {
    expect(bestAutoDiscount([{ ...base, modes: ["pickup"] }], ctx())?.discount).toBe(4);
    expect(bestAutoDiscount([{ ...base, modes: ["delivery"] }], ctx())).toBeNull();
  });
  it("catégorie ou article", () => {
    expect(bestAutoDiscount([{ ...base, kind: "fixed", value: 2, scope: { categories: ["desserts"] } }], ctx())?.discount).toBe(2);
    expect(bestAutoDiscount([{ ...base, value: 50, scope: { items: ["tacos"] } }], ctx())?.discount).toBe(15);
    expect(bestAutoDiscount([{ ...base, scope: { items: ["absent"] } }], ctx())).toBeNull();
  });
  it("jour et horaire (heure de Paris, fin exclue)", () => {
    expect(bestAutoDiscount([{ ...base, days: [2], start: "14:00", end: "17:00" }], ctx())?.discount).toBe(4);
    expect(bestAutoDiscount([{ ...base, days: [3] }], ctx())).toBeNull();
    expect(inAutoWindow({ start: "14:00", end: "15:00" }, tue15)).toBe(false);
    expect(inAutoWindow({ days: [1], start: "22:00", end: "02:00" }, new Date("2025-12-02T00:30:00Z"))).toBe(true);
  });
  it("toutes les conditions cumulées, meilleure remise retenue, inactives ignorées", () => {
    const r = bestAutoDiscount([{ ...base, value: 5 }, { ...base, id: "b", value: 20, enabled: false }, { ...base, id: "c", kind: "fixed", value: 6, minOrder: 30, modes: ["pickup"], days: [2], start: "11:00", end: "16:00" }], ctx());
    expect(r?.id).toBe("c"); expect(r?.discount).toBe(6);
  });
});
