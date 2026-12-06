import { z } from "zod";
import { currencySchema, moneyDecimals, type Currency } from "./money";

// TanStack's JSON search parser decodes numeric query values as numbers.
export const kaitoPeriodSchema = z.preprocess((value) => typeof value === "number" ? String(value) : value, z.enum(["today", "7", "30"]));
export type KaitoPeriod = z.infer<typeof kaitoPeriodSchema>;
export const kaitoInputSchema = z.object({ slug: z.string().trim().min(1).max(160), period: kaitoPeriodSchema.default("7"), currency: currencySchema.optional() }).strict();
export const kaitoAnalysisSchema = kaitoInputSchema.extend({ question: z.string().trim().min(3).max(600) });
export type KaitoInput = z.infer<typeof kaitoInputSchema>;
export type KaitoOrder = {
  id: string; created_at: string; currency: string; status: string; is_test: boolean;
  source: string; mode: string; payment_method: string; payment_status: string;
  payment_ref: string | null; total: number; refunded_amount: number; items: unknown;
};
export const ACTIVITY_STATUSES = new Set(["new", "accepted", "preparing", "ready", "delivering", "done"]);
const PAID_STATES = new Set(["paid", "partially_refunded", "refunded"]);
const ONLINE_REF = /^(mollie:|mollie_term:|pi_|cs_|paypal:|lyra:|sumup:)/;
export function kaitoDay(date: Date | string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(date));
}
function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10);
}
export function kaitoWindow(period: KaitoPeriod, now = new Date()) {
  const days = period === "today" ? 1 : Number(period), to = kaitoDay(now), from = shiftDay(to, 1 - days);
  return { from, to, previousFrom: shiftDay(from, -days), previousTo: shiftDay(from, -1), queryFrom: `${shiftDay(from, -days - 1)}T00:00:00Z`, capturedAt: now.toISOString() };
}
const itemSchema = z.object({ id: z.string().optional(), name: z.string().max(160), qty: z.number().finite().nonnegative(), total: z.number().finite().nonnegative() });
export function aggregateKaito(rows: KaitoOrder[], currency: Currency, from: string, to: string) {
  const minor = 10 ** moneyDecimals(currency);
  const amount = (n: number) => Math.round((Number.isFinite(n) ? n : 0) * minor);
  const selected = rows.filter((r) => !r.is_test && r.currency === currency && kaitoDay(r.created_at) >= from && kaitoDay(r.created_at) <= to);
  const activity = selected.filter((r) => ACTIVITY_STATUSES.has(r.status));
  let value = 0, online = 0, declared = 0, refunds = 0, pending = 0, authorized = 0;
  const products = new Map<string, { name: string; quantity: number; value: number }>();
  const channels = new Map<string, { key: string; orders: number; value: number }>();
  const modes = new Map<string, { key: string; orders: number; value: number }>();
  const daily = new Map<string, { day: string; orders: number; value: number }>();
  for (const r of selected) {
    refunds += amount(r.refunded_amount);
    if (PAID_STATES.has(r.payment_status)) {
      if (r.source !== "pos" && r.payment_method === "online" && ONLINE_REF.test(r.payment_ref ?? "")) online += amount(r.total);
      else declared += amount(r.total);
    } else if (r.payment_status === "authorized") authorized += amount(r.total);
    else if (ACTIVITY_STATUSES.has(r.status) && r.payment_status === "pending") pending += amount(r.total);
  }
  for (const r of activity) {
    const total = amount(r.total); value += total;
    for (const [map, key] of [[channels, r.source], [modes, r.mode]] as const) {
      const entry = map.get(key) ?? { key, orders: 0, value: 0 }; entry.orders++; entry.value += total; map.set(key, entry);
    }
    const day = kaitoDay(r.created_at), d = daily.get(day) ?? { day, orders: 0, value: 0 }; d.orders++; d.value += total; daily.set(day, d);
    if (!Array.isArray(r.items)) continue;
    for (const raw of r.items) {
      const parsed = itemSchema.safeParse(raw); if (!parsed.success) continue;
      const item = parsed.data, key = item.id ?? item.name;
      const p = products.get(key) ?? { name: item.name, quantity: 0, value: 0 }; p.quantity += item.qty; p.value += amount(item.total); products.set(key, p);
    }
  }
  const convert = (n: number) => n / minor;
  return {
    orders: activity.length, value: convert(value), average: activity.length ? convert(Math.round(value / activity.length)) : 0,
    online: convert(online), declared: convert(declared), refunds: convert(refunds), pending: convert(pending), authorized: convert(authorized),
    netRecorded: convert(online + declared - refunds), excludedOrders: selected.length - activity.length,
    products: [...products.values()].sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name)).slice(0, 8).map((p) => ({ ...p, value: convert(p.value) })),
    channels: [...channels.values()].sort((a, b) => b.orders - a.orders).map((p) => ({ ...p, value: convert(p.value) })),
    modes: [...modes.values()].sort((a, b) => b.orders - a.orders).map((p) => ({ ...p, value: convert(p.value) })),
    daily: [...daily.values()].sort((a, b) => a.day.localeCompare(b.day)).map((d) => ({ ...d, value: convert(d.value) })),
  };
}
export type KaitoMetrics = ReturnType<typeof aggregateKaito>;
export type KaitoReport = {
  restaurant: { name: string; slug: string; logo: string | null }; currency: Currency; currencies: Currency[];
  window: ReturnType<typeof kaitoWindow>; current: KaitoMetrics; previous: KaitoMetrics; generatedAt: string;
};
export const kaitoQuestions = ["Fais le bilan de cette période.", "Quels plats se vendent le mieux ?", "Quels canaux apportent le plus de commandes ?", "Quelles pistes pour améliorer le panier moyen ?"] as const;
export const kaitoChannelLabels: Record<string, string> = { web: "Site web", embed: "Site intégré", link: "Lien de commande", facebook: "Facebook", kiosk: "Borne", pos: "Caisse", phone: "Téléphone" };
export const kaitoModeLabels: Record<string, string> = { pickup: "À emporter", delivery: "Livraison", dine_in: "Sur place" };