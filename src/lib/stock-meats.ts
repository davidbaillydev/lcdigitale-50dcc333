import type { OptionData } from "./menu-options";

/** Keep the stable option IDs: availability is shared with ordering, never a price edit. */
export function meatStockGroups(data: OptionData, productId?: string) {
  return data.groups
    .filter((group) => /viande|prot[eé]ine/i.test(group.name))
    .filter((group) => productId === undefined || data.links.some((link) => link.product_id === productId && link.group_id === group.id && (!link.variant_id || data.variants.some((variant) => variant.product_id === productId && variant.id === link.variant_id))))
    .map((group) => ({ ...group, items: data.items.filter((item) => item.group_id === group.id) }))
    .filter((group) => group.items.length > 0);
}