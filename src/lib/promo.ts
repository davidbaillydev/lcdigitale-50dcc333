// Promotions : logique partagée (client = aperçu, serveur = calcul qui fait foi)
export type DiscountKind = "percent" | "fixed";
export type Marketing = {
  announcement?: { enabled: boolean; text: string };
  firstOrder?: { enabled: boolean; kind: DiscountKind; value: number; minOrder: number };
  autoDiscounts?: AutoDiscount[];
};

export function computeDiscount(kind: DiscountKind, value: number, subtotal: number) {
  const d = kind === "percent" ? (subtotal * Math.min(value, 100)) / 100 : value;
  return Math.round(Math.min(Math.max(d, 0), subtotal) * 100) / 100;
}

export const discountLabel = (kind: DiscountKind, value: number) =>
  kind === "percent" ? `-${value} %` : `-${value.toFixed(2).replace(".", ",")} €`;

export const normalizeCode = (c: string) => c.trim().toUpperCase().replace(/\s+/g, "");

export function announcementText(config: { marketing?: Marketing } | null | undefined) {
  const a = config?.marketing?.announcement;
  return a?.enabled && a.text.trim() ? a.text.trim() : null;
}

/** Ciblage d'un code promo : catégories et/ou articles (ids stables). Vide/null = toute la commande. */
export type PromoScope = { categories?: string[]; items?: string[] } | null | undefined;
export const isScoped = (s: PromoScope) => !!(s && ((s.categories?.length ?? 0) + (s.items?.length ?? 0)));

/** Sous-total des lignes éligibles au code ciblé. */
export function eligibleSubtotal(scope: PromoScope, lines: { id: string; total: number }[], categoryIdOf: (itemId: string) => string | undefined) {
  if (!isScoped(scope)) return Math.round(lines.reduce((s, l) => s + l.total, 0) * 100) / 100;
  const cats = new Set(scope!.categories ?? []);
  const items = new Set(scope!.items ?? []);
  const sum = lines.filter((l) => items.has(l.id) || cats.has(categoryIdOf(l.id) ?? "")).reduce((s, l) => s + l.total, 0);
  return Math.round(sum * 100) / 100;
}

/** Lignes du panier pour l'aperçu d'un code ciblé (le serveur recalcule à la commande). */
export function promoLines(
  catalog: { itemsById: Record<string, import("./menu").MenuItem | undefined> },
  lines: { itemId: string; qty: number; sel: import("./menu").Selections }[],
  price: (item: import("./menu").MenuItem, sel: import("./menu").Selections) => number,
) {
  return lines.flatMap((l) => { const it = catalog.itemsById[l.itemId]; return it ? [{ id: l.itemId, total: Math.round(price(it, l.sel) * l.qty * 100) / 100 }] : []; });
}

/** Remise automatique sans code : toutes les conditions renseignées doivent être remplies (vide = sans condition). */
export type OrderModeKey = "delivery" | "pickup" | "dine_in";
export type DiscountPayment = "all" | "card";
export type AutoDiscount = {
  id: string; enabled: boolean; name: string; kind: DiscountKind; value: number;
  minOrder?: number; modes?: OrderModeKey[]; channels?: ("web" | "kiosk")[];
  scope?: PromoScope; days?: number[]; start?: string; end?: string;
  /** Tous les paiements par défaut ; « card » exige une CB en ligne ou sur TPE. */
  paymentMethod?: DiscountPayment;
  /** Offre d'e-mail : inactive sans le paramètre du lien de campagne. */
  campaignOnly?: boolean;
};

/** Jour (0 = dimanche) et minutes depuis minuit, heure de Paris. */
export function parisClock(d: Date) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday")), minutes: Number(g("hour")) * 60 + Number(g("minute")) };
}
const toMin = (s?: string) => { const m = /^(\d{2}):(\d{2})$/.exec(s ?? ""); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

/** Créneau : fin exclusive ; un créneau de nuit (22:00–02:00) appartient à son jour de début. */
export function inAutoWindow(a: Pick<AutoDiscount, "days" | "start" | "end">, now: Date) {
  const { day, minutes } = parisClock(now);
  const days = a.days?.length ? a.days : null;
  const s = toMin(a.start), e = toMin(a.end);
  if (s == null || e == null || s === e) return !days || days.includes(day);
  if (s < e) return minutes >= s && minutes < e && (!days || days.includes(day));
  if (minutes >= s) return !days || days.includes(day);
  if (minutes < e) return !days || days.includes((day + 6) % 7);
  return false;
}

export function bestAutoDiscount(rules: AutoDiscount[] | undefined, ctx: {
  subtotal: number; mode?: OrderModeKey | undefined; channel: "web" | "kiosk"; now: Date;
  lines: { id: string; total: number }[]; categoryIdOf: (itemId: string) => string | undefined;
  offerId?: string | undefined; paymentMethod?: "card" | "other" | undefined;
}): { discount: number; label: string; id: string } | null {
  let best: { discount: number; label: string; id: string } | null = null;
  for (const a of rules ?? []) {
    if (!a.enabled || a.value <= 0) continue;
    if (a.campaignOnly && ctx.offerId !== a.id) continue;
    if (a.paymentMethod === "card" && ctx.paymentMethod !== "card") continue;
    if (ctx.subtotal < (a.minOrder ?? 0)) continue;
    if (a.modes?.length && (!ctx.mode || !a.modes.includes(ctx.mode))) continue;
    if (a.channels?.length && !a.channels.includes(ctx.channel)) continue;
    if (!inAutoWindow(a, ctx.now)) continue;
    const base = isScoped(a.scope) ? eligibleSubtotal(a.scope, ctx.lines, ctx.categoryIdOf) : ctx.subtotal;
    if (base <= 0) continue;
    const d = computeDiscount(a.kind, a.value, base);
    if (d > 0 && (!best || d > best.discount)) best = { discount: d, id: a.id, label: `${a.name || "Remise"} (${discountLabel(a.kind, a.value)})` };
  }
  return best;
}

/** Offre de campagne activée uniquement par un identifiant de lien valide. */
export function campaignOffer(marketing: Marketing | undefined, offerId: string | undefined) {
  if (!offerId || !/^[a-z0-9-]{1,30}$/.test(offerId)) return undefined;
  return marketing?.autoDiscounts?.find((a) => a.id === offerId && a.campaignOnly === true);
}

/** Lien sans code : l'identifiant ne contient ni contact ni information privée. */
export function campaignOfferUrl(origin: string, slug: string, offerId: string) {
  return `${origin.replace(/\/+$/, "")}/${encodeURIComponent(slug)}?offre=${encodeURIComponent(offerId)}`;
}
