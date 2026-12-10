import { describe, expect, it } from "vitest";
import { inlineMeatStockGroups, meatStockGroups, setInlineMeatAvailability } from "@/lib/stock-meats";
import { validateSelections, type Category } from "@/lib/menu";
import { groupsFor, type OptionData } from "@/lib/menu-options";

const options: OptionData = {
  variants: [],
  groups: [
    { id: "meat", name: "Deux viandes au choix", min_selection: 2, max_selection: 2, is_required: true, sort_order: 0 },
    { id: "protein", name: "Choix de protéine Wrap", min_selection: 1, max_selection: 1, is_required: true, sort_order: 1 },
    { id: "sauce", name: "Sauces au choix", min_selection: 0, max_selection: 1, is_required: false, sort_order: 2 },
  ],
  items: [
    { id: "kebab", group_id: "meat", name: "Kebab", price: 0, is_available: false, sort_order: 0 },
    { id: "poulet", group_id: "meat", name: "Poulet", price: 1, is_available: true, sort_order: 1 },
    { id: "wrap", group_id: "protein", name: "Poulet", price: 0, is_available: true, sort_order: 0 },
    { id: "mayo", group_id: "sauce", name: "Mayonnaise", price: 0, is_available: true, sort_order: 0 },
  ],
  links: [{ id: "link", product_id: "tacos", group_id: "meat", variant_id: null }],
};

describe("Ruptures des viandes", () => {
  const inline: Category[] = [{ id: "sandwichs", label: "Sandwichs", items: [{ id: "sandwich", name: "Sandwich 2 viandes", price: 8, options: [{ id: "viandes", label: "2 viandes au choix", min: 2, max: 2, choices: [{ id: "kebab", label: "Kebab" }, { id: "poulet", label: "Poulet", price: 1 }] }] }] }];
  it("finds inline meats even when no separate option groups exist", () => {
    expect(inlineMeatStockGroups(inline, "sandwich")[0]?.items.map((item) => item.name)).toEqual(["Kebab", "Poulet"]);
  });
  it("rejects an exhausted meat but keeps repeated available meats in a two-meat sandwich", () => {
    const changed = setInlineMeatAvailability(inline, "sandwich", "viandes", "kebab", false);
    const sandwich = changed[0]?.items[0];
    if (!sandwich) throw new Error("Missing sandwich");
    expect(validateSelections(sandwich, { viandes: ["kebab", "poulet"] })).toBe("2 viandes au choix : un choix est épuisé");
    expect(validateSelections(sandwich, { viandes: ["poulet", "poulet"] })).toBeNull();
    expect(sandwich.price).toBe(8);
    expect(sandwich.options?.[0]?.choices[1]).toEqual(inline[0]?.items[0]?.options?.[0]?.choices[1]);
    expect(inline[0]?.items[0]?.options?.[0]?.choices[0]?.soldOut).toBeUndefined();
  });
  it("restores inline meats and refuses unknown IDs or non-meat groups", () => {
    const changed = setInlineMeatAvailability(inline, "sandwich", "viandes", "kebab", false);
    expect(inlineMeatStockGroups(setInlineMeatAvailability(changed, "sandwich", "viandes", "kebab", true))[0]?.items[0]?.is_available).toBe(true);
    expect(() => setInlineMeatAvailability(inline, "sandwich", "sauces", "kebab", false)).toThrow("Choix de viande introuvable.");
  });
  it.each(["Tacos L", "Tacos XL", "Tacos XXL"])("shows linked meat availability for %s without unrelated proteins", (productId) => {
    const linked = { ...options, links: [{ id: "tacos-link", product_id: productId, group_id: "meat", variant_id: null }] };
    const groups = meatStockGroups(linked, productId);
    expect(groups.map((group) => group.id)).toEqual(["meat"]);
    expect(groups[0]?.items.map((item) => [item.name, item.is_available])).toEqual([["Kebab", false], ["Poulet", true]]);
    expect(meatStockGroups(linked, "Autre plat")).toEqual([]);
  });
  it("excludes stale variant links while retaining the actual tacos size choices", () => {
    const linked: OptionData = { ...options, variants: [{ id: "xl", product_id: "tacos", name: "XL", price: 10, is_default: true, is_available: true, sort_order: 0 }], links: [{ id: "valid", product_id: "tacos", group_id: "meat", variant_id: "xl" }, { id: "stale", product_id: "tacos", group_id: "protein", variant_id: "missing" }] };
    expect(meatStockGroups(linked, "tacos").map((group) => group.id)).toEqual(["meat"]);
  });
  it("includes meat and protein choices, without sauces", () => {
    expect(meatStockGroups(options).map((group) => group.id)).toEqual(["meat", "protein"]);
    expect(meatStockGroups(options)[0]?.items.map((item) => item.id)).toEqual(["kebab", "poulet"]);
  });
  it("keeps unavailable meat visible to staff and unavailable in the order choices", () => {
    expect(meatStockGroups(options)[0]?.items[0]?.is_available).toBe(false);
    expect(groupsFor("tacos", options)[0]?.choices.find((choice) => choice.id === "kebab")?.soldOut).toBe(true);
    expect(groupsFor("tacos", options)[0]?.choices.find((choice) => choice.id === "poulet")?.soldOut).toBeUndefined();
  });
  it("restores a meat without changing its price or another group", () => {
    const restored = { ...options, items: options.items.map((item) => item.id === "kebab" ? { ...item, is_available: true } : item) };
    expect(groupsFor("tacos", restored)[0]?.choices.find((choice) => choice.id === "kebab")).toEqual({ id: "kebab", label: "Kebab", price: 0 });
    expect(restored.items.find((item) => item.id === "poulet")?.price).toBe(1);
    expect(restored.items.find((item) => item.id === "wrap")).toEqual(options.items.find((item) => item.id === "wrap"));
  });
});