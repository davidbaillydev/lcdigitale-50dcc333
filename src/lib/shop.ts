import { currencyOf } from "./money";
// Règles d'un restaurant : horaires, créneaux, livraison (config stockée par restaurant)
export type Zone = { cp: string; city: string };
export type DeliveryConfig = { minOrder: number; fee: number; freeFrom: number; zones: Zone[]; geoZones?: import("./geo").GeoZone[]; origin?: import("./geo").LatLng };
export type Restaurant = {
  id: string;
  slug: string;
  name: string;
  city: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  menu_key: string;
  logo_url: string | null;
  menu: import("./menu").Category[] | null;
  vapi_assistant_id?: string | null;
  vapi_public_key?: string | null;
  vapi_phone_number?: string | null;
  is_vapi_web_enabled?: boolean;
  brand: { primary?: string; accent?: string; bannerPath?: string; bannerVideoPath?: string; coverUrl?: string };
  legal?: import("./legal").LegalInfo;
  enabled_features?: Partial<import("./features").Features>;
  /** 0 = dimanche. Plages en minutes depuis minuit (heure de Paris) */
  opening: Record<string, [number, number][]>;
  delivery: DeliveryConfig;
  config: {
    country?: import("./money").zCountry;
    currency?: import("./money").Currency;
    slotMinutes?: number; lead?: { pickup: number; delivery: number }; hoursLabel?: string; tagline?: string;
    /** Domaines personnalisés (ex. commande.monresto.fr) : leur racine ouvre la page du restaurant. */
    customDomains?: string[];
    /** Commandes acceptées automatiquement (sinon validation manuelle en cuisine) */
    autoAccept?: boolean;
    /** Réception des commandes suspendue (site, borne, QR, téléphone) */
    ordersPaused?: boolean;
    ordersResumeAt?: string;
    orderSound?: import("./order-sound").OrderSound;
    printing?: Partial<import("./ticket").PrintingConfig>;
    modes?: { pickup?: boolean; delivery?: boolean; dine_in?: boolean };
    /** Montant minimum de commande à emporter (€) ; null/absent = pas de minimum. */
    pickupMinOrder?: number | null;
    payments?: { online?: boolean; onlineDeliveryOnly?: boolean; preauth?: boolean; on_site?: boolean; counter?: boolean; card_terminal?: boolean; qr?: boolean };
    /** Voie B (BOI-TVA-DECLA-30-10-30 § 37 ex. 4) : borne 100 % carte bancaire, aucun encaissement espèces. */
    kiosk?: { cardOnly?: boolean };
    marketing?: import("./promo").Marketing;
    loyalty?: Partial<import("./loyalty").LoyaltySettings>;
    serviceFee?: Partial<import("./service-fee").ServiceFeeConfig>;
    /** Menu QR par table (nombre de tables) et lien d'avis Google proposé après la commande */
    embed?: { label: string; color: string; position: "right" | "left"; mode: "floating" | "inline"; domains: string[] };
    qr?: { tables?: number; reviewUrl?: string; room?: boolean; self?: boolean; tableValidation?: boolean };
    /** Moment de commande (ASAP / planifiée) et acceptation en cuisine */
    timing?: TimingConfig;
    upsell?: { mode?: "auto" | "manual"; itemIds?: string[]; categoryIds?: string[]; /** Écran « Avant de payer » (borne et site), éteint par défaut */ prompt?: boolean };
    reservations?: { enabled?: boolean; noShowFee?: number; maxParty?: number };
  };
};

export type TimingConfig = { asap?: boolean; scheduled?: boolean; scheduledWhileClosed?: boolean; prepMode?: "auto" | "manual"; defaultPrep?: number };
export function timingOf(r: Pick<Restaurant, "config">) {
  const t = r.config?.timing ?? {};
  let asap = t.asap !== false, scheduled = t.scheduled !== false;
  if (!asap && !scheduled) { asap = true; scheduled = true; }
  return { asap, scheduled, scheduledWhileClosed: t.scheduledWhileClosed !== false, prepMode: t.prepMode === "manual" ? "manual" as const : "auto" as const, defaultPrep: t.defaultPrep ?? 20 };
}

export const RESTAURANT_COLUMNS = "id, slug, name, city, address, phone, email, menu_key, logo_url, brand, menu, opening, delivery, config, legal, enabled_features, vapi_assistant_id, vapi_public_key, vapi_phone_number, is_vapi_web_enabled";

export const ORDERS_PAUSED_MSG = "Le restaurant ne prend pas de commandes pour le moment";
export function ordersPaused(r: Pick<Restaurant, "config">) { return r.config?.ordersPaused === true; }

export function deliveryFee(r: Restaurant, subtotal: number) {
  return subtotal >= r.delivery.freeFrom ? 0 : r.delivery.fee;
}

/** Minimum de commande à emporter configuré (€), ou null si aucun. */
export function pickupMinOrder(r: Pick<Restaurant, "config">): number | null {
  const v = r.config?.pickupMinOrder;
  return typeof v === "number" && v > 0 ? v : null;
}

const TZ = "Europe/Paris";
function parisParts(d: Date) {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  const p: Record<string, string> = Object.fromEntries(f.formatToParts(d).map((x) => [x.type, x.value]));
  const g = (k: string) => p[k] ?? "0";
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday"));
  return { wd, minutes: (+g("hour") % 24) * 60 + +g("minute") };
}

/** Start inclusive, end exclusive. Overnight windows belong to their starting day. */
export function isItemAvailable(item: import("./menu").MenuItem, date = new Date()): boolean {
  const s = item.schedule;
  if (!s) return true;
  if (!Number.isFinite(date.getTime())) return false;
  const { wd, minutes } = parisParts(date);
  const parse = (t: string | undefined, fallback: number) => t === undefined ? fallback : /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : NaN;
  const start = parse(s.start, 0), end = parse(s.end, 1440);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start === end) return false;
  const overnight = start > end;
  const day = overnight && minutes < end ? (wd + 6) % 7 : wd;
  return (!s.days || s.days.includes(day)) && (overnight ? minutes >= start || minutes < end : minutes >= start && minutes < end);
}

export function itemScheduleLabel(s: import("./menu").MenuItem["schedule"]): string {
  if (!s) return "";
  const days = s.days;
  const labels = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
  const sorted = [...new Set(days ?? [0, 1, 2, 3, 4, 5, 6])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const dayLabel = sorted.length === 7 ? "Tous les jours" : sorted.join(",") === "1,2,3,4,5" ? "Lun–Ven" : sorted.join(",") === "6,0" ? "Week-end" : sorted.length ? sorted.map((d) => labels[d]).join(", ") : "Aucun jour";
  const time = s.start && s.end ? `${s.start} – ${s.end}${s.start > s.end ? " (lendemain)" : ""}` : s.start ? `à partir de ${s.start}` : s.end ? `jusqu’à ${s.end}` : "Toute la journée";
  return `${dayLabel} · ${time}`;
}

export function assertItemAvailable(item: import("./menu").MenuItem, date = new Date()): void {
  if (!isItemAvailable(item, date)) throw new Error(`« ${item.name} » est indisponible à cet horaire. Disponible : ${itemScheduleLabel(item.schedule)} (heure de Paris).`);
}

/** Immediate uses now; a scheduled or capacity-rescheduled order uses its validated slot. */
export function itemOrderDate(asap: boolean, slot: string, now = new Date()): Date {
  return asap ? now : new Date(slot);
}

/** Créneaux disponibles aujourd'hui (ISO strings) */
export function availableSlots(r: Restaurant, mode: "pickup" | "delivery", now = new Date()): string[] {
  if (!scheduledOrderingAllowed(r, now)) return [];
  const step = r.config.slotMinutes ?? 20;
  const lead = r.config.lead ?? { pickup: 20, delivery: 40 };
  const { wd, minutes } = parisParts(now);
  const earliest = minutes + lead[mode];
  const out: string[] = [];
  for (const [start, end] of r.opening[String(wd)] ?? []) {
    for (let m = start + (mode === "delivery" ? step : 0); m <= end; m += step) {
      if (m >= earliest) out.push(new Date(now.getTime() + (m - minutes) * 60000).toISOString().slice(0, 16) + ":00.000Z");
    }
  }
  return out;
}

export function isValidSlot(r: Restaurant, mode: "pickup" | "delivery", iso: string, now = new Date()) {
  const t = new Date(iso).getTime();
  return availableSlots(r, mode, now).some((s) => Math.abs(new Date(s).getTime() - t) < 60000);
}

/** Receiving a scheduled order while closed never permits an out-of-hours slot. */
export function scheduledOrderingAllowed(r: Pick<Restaurant, "config" | "opening">, now = new Date()): boolean {
  const timing = timingOf(r);
  if (!timing.scheduled) return false;
  if (timing.scheduledWhileClosed) return true;
  const { wd, minutes } = parisParts(now);
  return (r.opening[String(wd)] ?? []).some(([a, b]) => minutes >= a && minutes < b);
}

/** Le restaurant est-il ouvert maintenant (et encore assez longtemps pour préparer) ? */
export function isOpenNow(r: Restaurant, mode: "pickup" | "delivery", now = new Date()) {
  const lead = (r.config.lead ?? { pickup: 20, delivery: 40 })[mode];
  const { wd, minutes } = parisParts(now);
  return (r.opening[String(wd)] ?? []).some(([a, b]) => minutes >= a && minutes + lead <= b + 15);
}
export const asapSlot = (r: Restaurant, mode: "pickup" | "delivery", now = new Date()) =>
  new Date(now.getTime() + (r.config.lead ?? { pickup: 20, delivery: 40 })[mode] * 60000).toISOString();

export const fmtTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("fr-FR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

/** Un mode/paiement est actif sauf s'il a été explicitement désactivé */
export const modeEnabled = (r: Restaurant, m: "pickup" | "delivery" | "dine_in") => r.config.modes?.[m] !== false && (m !== "delivery" || r.config.payments?.online !== false);
/** Borne en paiement exclusif par carte bancaire (dispense de logiciel de caisse sécurisé). */
export const kioskCardOnly = (r: Restaurant) => r.config.kiosk?.cardOnly === true;
/** Hors zone euro, le paiement en ligne du site est le Mobile Money : il est le moyen courant, pas une option réservée à la livraison. */
export const mobileMoneyMarket = (r: { config?: { currency?: string } | null }) => currencyOf(r) !== "EUR";
/**
 * Paiement en ligne sur le site (absent = actif). Désactivé, il coupe aussi la livraison.
 * En euros (carte), il peut être réservé à la livraison ; hors zone euro (Mobile Money), il vaut toujours pour tous les modes.
 */
export const onlinePaymentEnabled = (r: Restaurant, mode?: "pickup" | "delivery" | "dine_in") =>
  r.config.payments?.online !== false && (!mode || mode === "delivery" || mobileMoneyMarket(r) || r.config.payments?.onlineDeliveryOnly !== true);
/** Réactivation du paiement en ligne : si la livraison est coupée (désactivée ensemble), demander une confirmation explicite. */
export const onlineReactivateChoices = (r: Pick<Restaurant, "config">) =>
  r.config.modes?.delivery === false
    ? ["restore_delivery", "keep_delivery_off"] as const
    : [] as const;
export const paymentEnabled = (r: Restaurant, p: "on_site" | "counter" | "card_terminal") => r.config.payments?.[p] !== false;

/* ---------- Capacité de livraison par créneau ---------- */
export type DeliveryCapacity = { enabled?: boolean; mode?: "fixed" | "per_driver"; max?: number; perDriver?: number; slotMinutes?: 15 | 20 | 30 };
export function capacityOf(r: Pick<Restaurant, "delivery">) {
  const c = (r.delivery as DeliveryConfig & { capacity?: DeliveryCapacity }).capacity ?? {};
  const s = c.slotMinutes;
  return { enabled: c.enabled === true, mode: c.mode === "per_driver" ? "per_driver" as const : "fixed" as const, max: Math.max(1, c.max ?? 4), perDriver: Math.max(1, c.perDriver ?? 2), slotMinutes: (s === 15 || s === 20 || s === 30 ? s : 30) as 15 | 20 | 30 };
}
/** Plafond de livraisons par créneau (null = illimité). */
export function capacityLimit(cap: ReturnType<typeof capacityOf>, activeDrivers: number) {
  if (!cap.enabled) return null;
  return cap.mode === "per_driver" ? cap.perDriver * activeDrivers : cap.max;
}
/** Clé du créneau de capacité contenant l'heure donnée. */
export const capacityBucket = (iso: string, minutes: number) => String(Math.floor(new Date(iso).getTime() / (minutes * 60000)));
export const DELIVERY_FULL_MSG = "Ce créneau de livraison est complet, merci d'en choisir un autre.";

/** Pré-autorisation CB (empreinte, capture à l'acceptation) : option par restaurant, absente = débit immédiat habituel. */
export const preauthEnabled = (config: unknown) => (config as { payments?: { preauth?: boolean } } | null)?.payments?.preauth === true;
