import type { OptionData } from "./menu-options";

/** Keep the stable option IDs: availability is shared with ordering, never a price edit. */
export function meatStockGroups(data: OptionData) {
  return data.groups
    .filter((group) => /viande|prot[eé]ine/i.test(group.name))
    .map((group) => ({ ...group, items: data.items.filter((item) => item.group_id === group.id) }))
    .filter((group) => group.items.length > 0);
}