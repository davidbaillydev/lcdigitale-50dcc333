import { describe, expect, it } from "vitest";
import type { Category } from "@/lib/menu";
import { sizeUpgrade, upsellOffer, upsellPromptEnabled } from "@/lib/upsell";

const tacos = {
  id: "tacos", name: "Tacos", price: 0,
  options: [{ id: "size", label: "Taille / format", kind: "size" as const, min: 1, max: 1, choices: [{ id: "l", label: "L", price: 7 }, { id: "xl", label: "XL", price: 9 }, { id: "xxl", label: "XXL", price: 12, soldOut: true }] }],
};
const menu = { id: "menu", name: "Menu burger", price: 10, options: [{ id: "boisson", label: "Boisson au choix", min: 1, max: 1, choices: [{ id: "coca", label: "Coca" }] }] };
const categories: Category[] = [
  { id: "tacos", label: "Tacos", items: [tacos, menu, { id: "burger", name: "Burger", price: 8 }] },
  { id: "boissons", label: "Boissons", items: [{ id: "coca", name: "Coca", price: 2 }, { id: "eau", name: "Eau", price: 1 }] },
  { id: "frites", label: "Frites & accompagnements", items: [{ id: "frites", name: "Frites", price: 3 }] },
  { id: "desserts", label: "Desserts", items: [{ id: "tiramisu", name: "Tiramisu", price: 4 }] },
];
const line = (itemId: string, sel: Record<string, string[]> = {}, qty = 1) => ({ key: itemId + JSON.stringify(sel), itemId, qty, sel });

describe("Écran « Avant de payer »", () => {
  it("is off unless the restaurant turned it on", () => {
    expect(upsellPromptEnabled({ upsell: { } })).toBe(false);
    expect(upsellPromptEnabled(null)).toBe(false);
    expect(upsellPromptEnabled({ upsell: { prompt: true } })).toBe(true);
  });
  it("asks for a drink first, cheapest first", () => {
    const o = upsellOffer(categories, [line("burger")]);
    expect(o?.kind).toBe("drink");
    expect(o?.items.map((i) => i.id)).toEqual(["eau", "coca"]);
  });
  it("moves to the side dish, then dessert, then nothing", () => {
    expect(upsellOffer(categories, [line("burger"), line("coca")])?.kind).toBe("side");
    expect(upsellOffer(categories, [line("burger"), line("coca"), line("frites")])?.kind).toBe("dessert");
    expect(upsellOffer(categories, [line("burger"), line("coca"), line("frites"), line("tiramisu")])).toBeNull();
    expect(upsellOffer(categories, [])).toBeNull();
  });
  it("does not ask for a drink when a set menu already includes one", () => {
    expect(upsellOffer(categories, [line("menu", { boisson: ["coca"] })])?.kind).toBe("side");
  });
  it("skips unavailable items", () => {
    expect(upsellOffer(categories, [line("burger")], (i) => i.id !== "eau")?.items.map((i) => i.id)).toEqual(["coca"]);
  });
  it("offers the next size at the real menu price gap", () => {
    const u = sizeUpgrade(tacos, line("tacos", { size: ["l"] }, 2));
    expect(u).toMatchObject({ from: "L", to: "XL", delta: 2, qty: 2, sel: { size: ["xl"] } });
  });
  it("never offers a sold-out or missing larger size", () => {
    expect(sizeUpgrade(tacos, line("tacos", { size: ["xl"] }))).toBeNull();
    expect(sizeUpgrade(categories[0]!.items[2]!, line("burger"))).toBeNull();
  });
  it("refuses an upgrade that would invalidate choices tied to the current size", () => {
    const sized = { ...tacos, options: [...tacos.options, { id: "v", label: "Viande", min: 1, max: 1, forSize: "l", choices: [{ id: "p", label: "Poulet" }] }] };
    expect(sizeUpgrade(sized, line("tacos", { size: ["l"], v: ["p"] }))).toBeNull();
  });
});
