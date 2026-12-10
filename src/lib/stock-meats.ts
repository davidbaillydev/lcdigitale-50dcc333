import type { OptionData } from "./menu-options";
import type { Category } from "./menu";

export function inlineMeatStockGroups(categories: Category[], productId?: string) {
  return categories.flatMap((category) => category.items)
    .filter((product) => productId === undefined || product.id === productId)
    .flatMap((product) => (product.options ?? [])
      .filter((group) => /viande|prot[eé]ine/i.test(group.label))
      .filter((group) => group.choices.length > 0)
      .map((group) => ({
        ...group, productId: product.id, productName: product.name,
        items: group.choices.map((choice) => ({ id: choice.id, group_id: group.id, name: choice.label, price: choice.price ?? 0, is_available: !choice.soldOut, sort_order: 0 })),
      })));
}

/** Only the selected stable IDs change; prices, quantities and sibling meats remain untouched. */
export function setInlineMeatAvailability(categories: Category[], productId: string, groupId: string, choiceId: string, available: boolean): Category[] {
  const target = inlineMeatStockGroups(categories, productId).find((group) => group.id === groupId);
  if (!target?.items.some((choice) => choice.id === choiceId)) throw new Error("Choix de viande introuvable.");
  return categories.map((category) => ({ ...category, items: category.items.map((product) => product.id !== productId || !product.options ? product : {
    ...product, options: product.options.map((group) => group.id !== groupId ? group : {
      ...group, choices: group.choices.map((choice) => choice.id !== choiceId ? choice : { ...choice, soldOut: !available }),
    }),
  }) }));
}

/** Keep the stable option IDs: availability is shared with ordering, never a price edit. */
export function meatStockGroups(data: OptionData, productId?: string) {
  return data.groups
    .filter((group) => /viande|prot[eé]ine/i.test(group.name))
    .filter((group) => productId === undefined || data.links.some((link) => link.product_id === productId && link.group_id === group.id && (!link.variant_id || data.variants.some((variant) => variant.product_id === productId && variant.id === link.variant_id))))
    .map((group) => ({ ...group, items: data.items.filter((item) => item.group_id === group.id) }))
    .filter((group) => group.items.length > 0);
}