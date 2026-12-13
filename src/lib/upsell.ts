import { activeGroups, fromPrice, unitPrice, validateSelections, type Category, type MenuItem, type Selections } from "./menu";

/** Familles d'articles reconnues par le libellé de catégorie (ou de groupe de choix). */
export const KINDS: [string, RegExp][] = [
  ["drink", /boisson|drink|soda|bi[eè]re|vin|jus|eau|th[eé]|caf[eé]/i],
  ["dessert", /dessert|douceur|sucr|glace|mochi|p[aâ]tisserie/i],
  ["sauce", /sauce/i],
  ["side", /accompagnement|side|riz|frite|entr[eé]e|nem|gyoza|salade|soupe/i],
];

/** Plat simple = aucun choix obligatoire. */
export const isSimple = (i: MenuItem) => !i.builder && !(i.options ?? []).some((g) => g.min > 0);

export type UpsellKind = "drink" | "side" | "dessert";
export type UpsellLine = { key: string; itemId: string; qty: number; sel: Selections };
export type SizeUpgrade = { key: string; itemId: string; itemName: string; qty: number; from: string; to: string; sel: Selections; delta: number };
export type UpsellOffer = { kind: UpsellKind | null; items: MenuItem[]; upgrade: SizeUpgrade | null };

/** Ordre de la question posée avant paiement : une seule famille, la première qui manque. */
const ASK_ORDER: UpsellKind[] = ["drink", "side", "dessert"];
export const UPSELL_TITLES: Record<UpsellKind, string> = {
  drink: "Une boisson avec votre commande ?",
  side: "Un accompagnement avec ça ?",
  dessert: "Une petite douceur pour finir ?",
};

/** L'écran « Avant de payer » est éteint tant que le restaurant ne l'a pas activé. */
export const upsellPromptEnabled = (config: { upsell?: { prompt?: boolean } } | null | undefined) => config?.upsell?.prompt === true;

const kindRe = (kind: UpsellKind) => KINDS.find(([k]) => k === kind)![1];

/** Passage à la taille juste au-dessus, au vrai écart de prix de la carte ; jamais si les choix déjà faits deviennent invalides. */
export function sizeUpgrade(item: MenuItem, line: UpsellLine): SizeUpgrade | null {
  const g = item.options?.find((x) => x.kind === "size");
  const currentId = g ? line.sel[g.id]?.[0] : undefined;
  const current = g?.choices.find((c) => c.id === currentId);
  if (!g || !current) return null;
  const next = g.choices
    .filter((c) => !c.soldOut && (c.price ?? 0) > (current.price ?? 0))
    .sort((a, b) => (a.price ?? 0) - (b.price ?? 0))[0];
  if (!next) return null;
  const sel: Selections = { ...line.sel, [g.id]: [next.id] };
  if (validateSelections(item, sel) !== null) return null;
  const delta = Math.round((unitPrice(item, sel) - unitPrice(item, line.sel)) * 100) / 100;
  if (!(delta > 0)) return null;
  return { key: line.key, itemId: item.id, itemName: item.name, qty: line.qty, from: current.label, to: next.label, sel, delta };
}

/** Question unique avant paiement : première famille absente du panier (boisson, accompagnement, dessert) + taille supérieure éventuelle. */
export function upsellOffer(categories: Category[], lines: UpsellLine[], available: (i: MenuItem) => boolean = () => true, max = 4): UpsellOffer | null {
  if (!lines.length) return null;
  const byId = new Map(categories.flatMap((c) => c.items.map((i) => [i.id, i] as const)));
  const inCart = new Set(lines.map((l) => l.itemId));
  let kind: UpsellKind | null = null;
  let items: MenuItem[] = [];
  for (const k of ASK_ORDER) {
    const re = kindRe(k);
    const cats = categories.filter((c) => re.test(c.label));
    // Déjà couvert : un article de la famille, ou une formule dont un choix de cette famille est renseigné.
    const covered = cats.some((c) => c.items.some((i) => inCart.has(i.id))) || lines.some((l) => {
      const it = byId.get(l.itemId);
      return !!it && activeGroups(it, l.sel).some((g) => g.kind !== "size" && re.test(g.label) && (l.sel[g.id] ?? []).length > 0);
    });
    if (covered) continue;
    const list = cats.flatMap((c) => c.items).filter((i) => !i.hidden && available(i))
      .sort((a, b) => Number(isSimple(b)) - Number(isSimple(a)) || (fromPrice(a) ?? a.price) - (fromPrice(b) ?? b.price));
    if (list.length) { kind = k; items = list.slice(0, max); break; }
  }
  let upgrade: SizeUpgrade | null = null;
  for (const l of lines) {
    const it = byId.get(l.itemId);
    upgrade = it ? sizeUpgrade(it, l) : null;
    if (upgrade) break;
  }
  return kind || upgrade ? { kind, items, upgrade } : null;
}
