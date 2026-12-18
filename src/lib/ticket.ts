// Impression de tickets thermiques (80 mm / 58 mm) via le dialogue d'impression du navigateur.
import { formatMoney, type Currency } from "./money";
import { useEffect, useState } from "react";
import { allergenLabel } from "./allergens";
import type { Catalog } from "./catalogs";
import type { OptionData } from "./menu-options";
import { ticketLegalLines, vatBreakdown, vatRateLabel, type TicketLegal, type VatRow } from "./ticket-vat";
import { shortReceiptHash, POS_SOFTWARE_VERSION } from "./pos-integrity";
import { formatDeliveryKm, kitchenDeliveryInfo } from "./kitchen-delivery";
import type { LatLng } from "./geo";
import { INVOICE_QR_HINT, INVOICE_QR_TITLE, qrSvg, ticketInvoiceUrl } from "./invoice-link";

/** Nom commercial inchangé ; la taille choisie reste visible. */
export const itemTitle = (it: { name: string; size?: { name: string } | null }) => (it.size ? `${it.name} [${it.size.name}]` : it.name);

export type TicketWidth = 80 | 58;
export type TicketKind = "kitchen" | "receipt";
export type KioskTicketContext = { id: string | null; label?: string };
export function kioskTicketLines(o: TicketOrder, kind: TicketKind, context?: KioskTicketContext): string[] {
  if (o.source !== "kiosk" || kind !== "receipt" || !context) return [];
  const clean = (s: string) => s.replace(/[\x00-\x1f\x7f]/g, " ").trim();
  const title = context.id ? `BORNE ${clean(context.id).toUpperCase()}` : "BORNE — CETTE TABLETTE";
  const label = clean(context.label ?? "");
  return label && label.toUpperCase() !== title ? [title, label] : [title];
}
export type TicketOrder = {
  /** Client-side only: printed reprint of an already issued receipt. */
  duplicate?: boolean;
  currency?: Currency;
  pos_receipt_number?: number | null;
  pos_fiscal_hash?: string | null;
  pos_vat?: VatRow[] | null;
  pos_tender?: { method: "cash" | "card" | "meal_voucher"; given?: number; change?: number } | null;
  pos_payments?: import("./pos-register").PosPayment[] | null;
  pos_discount?: import("./pos-register").PosDiscount | null;
  is_test?: boolean;
  /** Code secret de la facture (QR « Ma facture » des tickets borne et caisse). */
  invoice_code?: string | null;
  order_number: number; customer_name?: string | null; phone?: string | null; email?: string | null; mode: string;
  address?: string | null; city?: string | null; postal_code?: string | null; delivery_lat?: number | null; delivery_lng?: number | null; zone_name?: string | null;
  slot: string; created_at?: string; asap?: boolean; first_name?: string | null; last_name?: string | null;
  items: { id?: string; name: string; qty: number; total?: number; category?: string; details?: string[]; allergens?: string[]; size?: { id?: string; name: string } | null; selected_options?: { id?: string; name: string; price: number; group?: string }[]; vatRate?: number }[];
  notes?: string | null; total: number | string; subtotal?: number | string | null; delivery_fee?: number | string | null; service_fee?: number | string | null;
  discount?: number | string | null; promo_code?: string | null;
  payment_method: string; payment_status?: string | null; source?: string | null; table_label?: string | null; room_label?: string | null;
};

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] ?? c);
export const ticketMoney = (n: unknown, currency: Currency = "EUR") => formatMoney(Number(n ?? 0), currency);
const time = (d: string) => new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
export const modeLabel = (m: string) => (m === "delivery" ? "LIVRAISON" : m === "dine_in" ? "SUR PLACE" : "À EMPORTER");
/** Ticket client d'une commande non encore réglée : bon de commande à régler au comptoir. */
export const isPreorder = (kind: TicketKind, o: { payment_method: string; payment_status?: string | null }) => kind === "receipt" && !isPaid(o);
export const isPaid = (o: { payment_method: string; payment_status?: string | null }) => o.payment_status ? o.payment_status === "paid" : o.payment_method === "online";
export const payLabel = (p: string, paid = false, test = false) =>
  test ? "CB Test (Admin) - Aucun encaissement" : p === "online" ? paid ? "Payé en ligne" : "Paiement en ligne (en attente)" : p === "card_terminal" ? "Carte bancaire (au comptoir)" : p === "counter" ? "Paiement au comptoir" : "Paiement à la remise";
/** Mention de règlement du ticket client, selon le mode et l'état de paiement (sans mention « non fiscal »). */
export const settlementNote = (o: { payment_method: string; payment_status?: string | null; is_test?: boolean }) =>
  o.is_test ? "CB Test (Admin) — Paiement simulé, aucun encaissement, aucune facture" : isPaid(o)
    ? o.payment_method === "online"
      ? "Payé en ligne — Facture envoyée par email et accessible sur votre lien de suivi"
      : "Reçu de paiement — Facture disponible sur demande"
    : "Bon de commande — À régler au comptoir avant remise";

export type KitchenFields = { allergens: boolean; options: boolean; notes: boolean; customer: boolean; contact: boolean; prices: boolean; paid: boolean; qc: boolean };
export type TicketTextSize = "compact" | "normal" | "large" | "xlarge";
export const TICKET_TEXT_SIZES: readonly TicketTextSize[] = ["compact", "normal", "large", "xlarge"];
export type TicketFont = "sans" | "mono" | "condensed";
export type TicketStyle = { textSize?: TicketTextSize; font?: TicketFont };
/** Réglages d'affichage passés aux rendus : champs cuisine + style du texte. */
export type TicketFieldsIn = Partial<KitchenFields> & TicketStyle;
export type PrintTrigger = "arrival" | "acceptance";
export type PrintingConfig = { width: TicketWidth; /** Ancien réglage global, conservé = autoKitchen || autoReceipt. */ auto: boolean; autoKitchen: boolean; autoReceipt: boolean; trigger: PrintTrigger; textSize: TicketTextSize; font: TicketFont; kitchen: KitchenFields };
export const TICKET_FONTS: Record<TicketFont, string> = {
  sans: "Arial, Helvetica, sans-serif",
  mono: "'Courier New', Courier, monospace",
  condensed: "'Arial Narrow', 'Roboto Condensed', 'Helvetica Neue Condensed', sans-serif-condensed, Arial, sans-serif",
};
const HTML_SIZES: Record<TicketWidth, Record<TicketTextSize, number>> = {
  80: { compact: 17, normal: 19, large: 21, xlarge: 23 },
  58: { compact: 14, normal: 16, large: 17, xlarge: 19 },
};
/** Taille de base du texte HTML (px) selon le rouleau et la taille choisie. */
export function ticketFontSize(width: TicketWidth, size: TicketTextSize = "normal") {
  return HTML_SIZES[width][size];
}
/** Tickets à imprimer automatiquement au déclencheur configuré. */
export function autoPrintKinds(p: Pick<PrintingConfig, "autoKitchen" | "autoReceipt">): TicketKind[] {
  return [...(p.autoKitchen ? ["kitchen" as const] : []), ...(p.autoReceipt ? ["receipt" as const] : [])];
}
export function autoPrintLabel(p: Pick<PrintingConfig, "autoKitchen" | "autoReceipt">) {
  return p.autoKitchen && p.autoReceipt ? "auto : cuisine + caisse" : p.autoKitchen ? "auto : cuisine seule" : p.autoReceipt ? "auto : caisse seule" : "manuel";
}
/** Style + champs cuisine d'une configuration, prêt à passer aux rendus. */
export const printingFields = (p: Pick<PrintingConfig, "kitchen" | "textSize" | "font">): TicketFieldsIn => ({ ...p.kitchen, textSize: p.textSize, font: p.font });
export type TicketShop = { currency?: Currency; name: string; address?: string | null; phone?: string | null; slug?: string; customDomains?: string[] | undefined; optionData?: OptionData | undefined; catalog?: Catalog | undefined; /** Taux par défaut (mentions légales). */ vatRate?: number | string | null | undefined; legal?: TicketLegal | null | undefined; /** Coordonnées du restaurant, pour la distance du ticket. */ origin?: LatLng | null | undefined };
export function ticketWebsite(shop: TicketShop) {
  const domain = shop.customDomains?.find((d) => /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(d));
  return domain ?? (shop.slug ? `restaurant.lcdigitale.fr/${shop.slug}` : "restaurant.lcdigitale.fr");
}
export function ticketCustomer(o: TicketOrder): [string, string][] {
  const rows: [string, string][] = [];
  if (o.first_name) rows.push(["Prénom:", o.first_name]);
  if (o.last_name) rows.push(["Nom:", o.last_name]);
  if (!o.first_name && !o.last_name && o.customer_name) rows.push(["Nom:", o.customer_name]);
  if (o.email) rows.push(["Email:", o.email]);
  if (o.phone && o.phone !== "-") rows.push(["Téléphone:", o.phone]);
  return rows;
}

/** Adresse complète, distance et zone du ticket ; mêmes lignes en HTML et en thermique. */
export function ticketDeliveryLines(o: TicketOrder, shop: TicketShop): string[] {
  if (o.mode !== "delivery") return [];
  const info = kitchenDeliveryInfo(o, shop.origin ?? null);
  const lines: string[] = [info.address ? `Adresse: ${info.address}` : "Adresse non renseignée"];
  if (info.km !== null) lines.push(`Distance: ${formatDeliveryKm(info.km)}`);
  if (info.zone) lines.push(`Zone: ${info.zone}`);
  return lines;
}

export function printingDefaults(p?: Partial<PrintingConfig> | null): PrintingConfig {
  return {
    width: p?.width === 58 ? 58 : 80,
    auto: (p?.autoKitchen ?? p?.auto ?? false) || (p?.autoReceipt ?? p?.auto ?? false),
    autoKitchen: p?.autoKitchen ?? p?.auto ?? false, autoReceipt: p?.autoReceipt ?? p?.auto ?? false,
    // Preserve existing restaurants' arrival behaviour until explicitly changed.
    trigger: p?.trigger === "acceptance" ? "acceptance" : "arrival",
    textSize: p?.textSize && TICKET_TEXT_SIZES.includes(p.textSize) ? p.textSize : "normal",
    font: p?.font === "mono" || p?.font === "condensed" ? p.font : "sans",
    kitchen: { allergens: false, options: true, notes: true, customer: true, contact: false, prices: false, paid: true, qc: false, ...(p?.kitchen ?? {}) },
  };
}

/** Présentation commune aux tickets HTML et thermiques ; les réglages cuisine restent respectés. */
export function ticketFields(kind: TicketKind, fieldsIn?: TicketFieldsIn): KitchenFields {
  const { textSize: _t, font: _f, ...fields } = fieldsIn ?? {};
  return kind === "receipt"
    ? { allergens: fields?.allergens === true, options: true, notes: true, customer: true, contact: true, prices: true, paid: true, qc: false }
    : { ...printingDefaults().kitchen, ...fields };
}
/** Retire tout préfixe résiduel « Supplément : » / « Supplement : » et les « + » en tête. */
export function cleanOptionLabel(raw: string): string {
  let s = String(raw ?? "").trim();
  for (let prev = ""; prev !== s; ) {
    prev = s;
    s = s.replace(/^suppl[eéèê]ments?\s*:?\s*/iu, "").replace(/^\+\s*/, "").trim();
  }
  return s;
}
/** Retrouve uniquement un groupe non ambigu, par les identifiants figés ; jamais par le nom. */
function optionGroupLabel(it: TicketOrder["items"][number], optionId: string | undefined, shop?: TicketShop): string | undefined {
  if (!it.id || !optionId) return undefined;
  const labels = new Set<string>();
  for (const g of shop?.catalog?.itemsById[it.id]?.options ?? []) {
    if (g.kind !== "size" && (!g.forSize || g.forSize === it.size?.id) && g.choices.some((c) => c.id === optionId)) labels.add(g.label);
  }
  const data = shop?.optionData;
  if (data) for (const link of data.links) {
    if (link.product_id !== it.id || (link.variant_id && link.variant_id !== it.size?.id)) continue;
    if (!data.items.some((o) => o.id === optionId && o.group_id === link.group_id)) continue;
    const group = data.groups.find((g) => g.id === link.group_id);
    if (group) labels.add(group.name);
  }
  return labels.size === 1 ? [...labels][0] : undefined;
}
/** Un choix par ligne avec son groupe ; prix et noms figés restent inchangés. */
export function ticketOptions(it: TicketOrder["items"][number], shop?: TicketShop): string[] {
  const eur = (n: unknown) => ticketMoney(n, shop?.currency ?? "EUR");
  const choices: string[] = [];
  const addChoice = (input: string) => {
    const raw = cleanOptionLabel(input);
    if (!raw) return;
    const m = raw.match(/^([^:]+?)\s*:\s*(.+)$/);
    if (!m) { choices.push(raw); return; }
    const g = (m[1] ?? "").trim(), v = cleanOptionLabel(m[2] ?? "");
    for (const value of v.split(/,\s*/).filter(Boolean)) choices.push(`${g}: ${value}`);
  };
  const paid: string[] = [];
  for (const d of it.details ?? []) addChoice(d);
  for (const op of it.selected_options ?? []) {
    const original = cleanOptionLabel(op.name);
    const group = original.includes(":") ? undefined : (op.group || optionGroupLabel(it, op.id, shop));
    const label = group ? `${cleanOptionLabel(group)}: ${original}` : original;
    if (Number(op.price) > 0) {
      const name = label;
      const m = name.match(/^([^:]+?)\s*:\s*(.+)$/);
      paid.push(m ? `${(m[1] ?? "").trim()}: ${cleanOptionLabel(m[2] ?? "")} (+${eur(op.price)})` : `+ ${name} (+${eur(op.price)})`);
    } else addChoice(label);
  }
  return [...paid.filter((p) => !p.startsWith("+ ")), ...choices, ...paid.filter((p) => p.startsWith("+ "))];
}
/** Ventilation par taux : taux figé de la ligne, sinon carte, sinon défaut ; aucune si franchise en base. */
export function ticketVat(o: TicketOrder, shop?: TicketShop): VatRow[] {
  if (o.source === "pos" && o.pos_vat) return o.pos_vat;
  if (shop?.legal?.vatExemption?.trim()) return [];
  const itemRates = shop?.catalog ? Object.fromEntries(Object.entries(shop.catalog.itemsById).map(([k, v]) => [k, v?.vatRate])) : undefined;
  return vatBreakdown(o, { defaultRate: shop?.vatRate, ...(itemRates ? { itemRates } : {}) });
}
export function ticketTotals(o: TicketOrder, shop?: TicketShop) {
  const total = Number(o.total);
  const subtotal = o.subtotal != null ? Number(o.subtotal) : Math.round((total - Number(o.delivery_fee ?? 0) - Number(o.service_fee ?? 0) + Number(o.discount ?? 0)) * 100) / 100;
  return { subtotal, vat: Math.round(ticketVat(o, shop).reduce((s, r) => s + r.vat, 0) * 100) / 100, total };
}
export function ticketTiming(o: TicketOrder) {
  const minutes = o.created_at ? Math.max(0, Math.round((Date.parse(o.slot) - Date.parse(o.created_at)) / 60_000)) : 0;
  return { label: o.asap ? "Dès que possible" : "Prévu pour", value: o.asap && Number.isFinite(minutes) && minutes > 0 ? `${minutes} min` : time(o.slot) };
}

/** Largeur choisie sur cet appareil (null = pas de choix local). */
export function getDeviceTicketWidth(): TicketWidth | null {
  if (typeof window === "undefined") return null;
  try { const v = localStorage.getItem("ticket-width"); return v === "58" ? 58 : v === "80" ? 80 : null; } catch { return null; }
}
/** Largeur mémorisée pour l'imprimante directe configurée, le cas échéant. */
export function getPrinterTicketWidth(): TicketWidth | null {
  if (typeof window === "undefined") return null;
  try {
    const p = JSON.parse(localStorage.getItem("lc-direct-printer") ?? "null") as { width?: number } | null;
    return p?.width === 58 ? 58 : p?.width === 80 ? 80 : null;
  } catch { return null; }
}
/** Largeur effective : imprimante configurée en priorité, sinon choix de l'appareil, sinon défaut du restaurant. */
export function getTicketWidth(fallback: TicketWidth = 80): TicketWidth { return getPrinterTicketWidth() ?? getDeviceTicketWidth() ?? fallback; }
export function setTicketWidth(w: TicketWidth) {
  try { localStorage.setItem("ticket-width", String(w)); } catch { /* stockage indisponible */ }
  // Mémorise aussi le format sur l'imprimante directe configurée.
  try {
    const raw = localStorage.getItem("lc-direct-printer");
    if (raw) { const p = JSON.parse(raw); p.width = w; localStorage.setItem("lc-direct-printer", JSON.stringify(p)); }
  } catch { /* stockage indisponible */ }
  window.dispatchEvent(new CustomEvent("lc-ticket-width", { detail: w }));
}
/** Hook : largeur effective, synchronisée entre composants. */
export function useTicketWidth(fallback: TicketWidth): [TicketWidth, (w: TicketWidth) => void] {
  const [w, setW] = useState<TicketWidth>(fallback);
  useEffect(() => {
    const sync = () => setW(getTicketWidth(fallback));
    sync(); window.addEventListener("lc-ticket-width", sync);
    return () => window.removeEventListener("lc-ticket-width", sync);
  }, [fallback]);
  return [w, setTicketWidth];
}

/** Coupures préférées dans les adresses web et e-mails : avant « . » et « @ », après « / ». */
const soft = (escaped: string) => /[@/]|\.[a-z]{2,}/i.test(escaped) && !/\s/.test(escaped) ? escaped.replace(/([.@])/g, "<wbr>$1").replace(/\//g, "/<wbr>") : escaped;

export function ticketHtml(o: TicketOrder, kind: TicketKind, width: TicketWidth, shopIn: TicketShop | string, fieldsIn?: TicketFieldsIn, kioskContext?: KioskTicketContext) {
  const shop = typeof shopIn === "string" ? { name: shopIn } : shopIn;
  const currency = o.currency ?? "EUR";
  const eur = (n: unknown) => ticketMoney(n, currency);
  const restaurant = shop.name;
  const f = ticketFields(kind, fieldsIn);
  const totals = ticketTotals(o, shop);
  const vatRows = ticketVat(o, shop);
  const legal = kind === "receipt" ? ticketLegalLines(shop.legal, shop.name) : [];
  const timing = ticketTiming(o);
  const big = ticketFontSize(width, fieldsIn?.textSize);
  const font = TICKET_FONTS[fieldsIn?.font ?? "sans"];
  const items = o.items.map((it) => `
    <div class="row item"><b>${it.qty}x ${esc(itemTitle(it))}</b>${f.prices && it.total != null ? `<span>${eur(it.total)}</span>` : ""}</div>
    ${(f.options ? ticketOptions(it, { ...shop, currency }) : []).map((d) => `<div class="det">${esc(d)}</div>`).join("")}
    ${f.allergens && it.allergens?.length ? `<div class="alg">⚠ ALLERGÈNES : ${it.allergens.map((a) => esc(allergenLabel(a)).toUpperCase()).join(", ")}</div>` : ""}`).join("");
  const allAlg = [...new Set(o.items.flatMap((i) => i.allergens ?? []))];
  const invoiceQr = ticketInvoiceUrl(o, kind, shop);
  const deliveryLines = ticketDeliveryLines(o, shop);
  const deliveryHtml = deliveryLines.map((l, i) => `<div class="${i === 0 ? "addr" : "det"}">${esc(l)}</div>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Ticket ${o.order_number}</title><style>
    @page { size: ${width}mm auto; margin: 0; }
    * { box-sizing: border-box; }
    :root { --ticket-ink: #000; --ticket-paper: #fff; }
    body { width: ${width}mm; margin: 0; padding: 3mm; font: ${big}px/${fieldsIn?.textSize === "compact" ? 1.3 : 1.4} ${font}; color: var(--ticket-ink); background: var(--ticket-paper); }
    .c { text-align: center; } .xl { font-size: ${big * 2}px; font-weight: bold; } .l { font-size: ${big * 1.3}px; font-weight: bold; }
    body { overflow-wrap: anywhere; }
    .row { display: flex; justify-content: space-between; gap: 4px; margin-top: 4px; }
    .row > :first-child { min-width: 0; } .row > span:last-child { flex-shrink: 0; white-space: nowrap; }
    .item { font-size: ${big + 2}px; font-weight: bold; margin-top: 10px; }
    .cat { margin-top: 8px; font-size: ${big - 3}px; }
    .det { padding-left: 10px; font-size: ${big}px; font-weight: ${fieldsIn?.textSize === "large" || fieldsIn?.textSize === "xlarge" ? 600 : 400}; line-height: 1.4; }
    .addr { border: 2px solid var(--ticket-ink); padding: 4px 6px; margin-top: 6px; font-weight: bold; font-size: ${big + 1}px; }
    .customer .cr { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 8px; margin-top: 2px; }
    .customer .value { margin-left: auto; max-width: 100%; text-align: right; font-weight: bold; } .section { margin: 12px 0 4px; font-weight: bold; }
    .promo { border: 1px solid var(--ticket-ink); padding: 10px 5px; margin: 12px 0; text-align: center; font-weight: bold; }
    hr { border: 0; border-top: 1px dashed #000; margin: 6px 0; }
    .alg { padding-left: 10px; font-size: ${big - 2}px; font-weight: bold; }
    .note { border: 3px double #000; padding: 6px; margin-top: 8px; font-weight: bold; font-size: ${big + 1}px; background: #fff; }
    .box { border: 2px solid #000; padding: 6px; margin-top: 6px; display: flex; justify-content: space-around; font-weight: bold; }
    .ck { display: inline-block; width: 1em; height: 1em; border: 2px solid #000; vertical-align: -2px; margin-right: 4px; text-align: center; line-height: .9em; }
    .band { background: var(--ticket-ink); color: var(--ticket-paper); padding: 7px 10px; margin: 8px 0; border-radius: 2px; font-size: ${big + 2}px; line-height: 1.3; font-weight: 700; letter-spacing: .03em; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .band.row { align-items: start; }
    .vat { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: ${Math.min(big - 2, width === 80 ? 16 : 12)}px; } .vat th, .vat td { text-align: right; padding: 1px 2px; white-space: nowrap; overflow-wrap: normal; } .vat th:first-child, .vat td:first-child { text-align: left; } .vat th { border-bottom: 1px solid #000; } .vat .tot td { border-top: 1px solid #000; font-weight: bold; }
    .qr { border: 2px solid var(--ticket-ink); padding: 6px; margin: 10px 0; text-align: center; } .qr svg { display: block; margin: 4px auto; }
    .sig { margin-top: 14px; border-bottom: 1px dotted #000; height: 1.4em; }
  </style></head><body>
    <div class="c">${kind === "kitchen" ? "TICKET CUISINE" : isPreorder(kind, o) ? "BON DE PRÉ-COMMANDE - À RÉGLER EN CAISSE" : "TICKET CLIENT"}</div>
    ${kind === "receipt" && o.duplicate ? `<div class="c l">*** DUPLICATA ***</div>` : ""}
    <hr><div class="c xl">N° ${kind === "receipt" ? o.pos_receipt_number ?? o.order_number : o.order_number}</div>
    ${kioskTicketLines(o, kind, kioskContext).map((l) => `<div class="c l">${esc(l)}</div>`).join("")}
    ${kind === "receipt" && o.pos_receipt_number != null ? `<div class="c">Commande n° ${o.order_number}</div>` : ""}
    <div class="band">${payLabel(o.payment_method, isPaid(o), o.is_test)}</div>
    <div class="band row"><span>${esc(timing.label)}</span><span>${esc(timing.value)}</span></div>
    <div class="band">${modeLabel(o.mode)}${o.source === "kiosk" ? " · BORNE" : o.source === "phone" ? " · TÉL IA" : ""}${o.table_label ? ` · TABLE ${esc(o.table_label)}` : ""}${o.room_label ? ` · CHAMBRE ${esc(o.room_label)}` : ""}</div>
    ${f.customer && ticketCustomer(o).length ? `<div class="section">Informations clients:</div><div class="customer">${ticketCustomer(o).map(([label, value]) => `<div class="cr"><span>${label}</span><span class="value">${soft(esc(value))}</span></div>`).join("")}</div>` : ""}
    ${deliveryHtml}
    <div class="section">Articles:</div>${items}
    ${f.allergens && kind === "kitchen" && allAlg.length ? `<div class="note">ALLERGÈNES COMMANDE : ${allAlg.map((a) => esc(allergenLabel(a))).join(", ")}</div>` : ""}
    ${f.notes && o.notes ? `<div class="note">⚠ REMARQUE CLIENT : ${esc(o.notes)}</div>` : ""}
    <hr>
    ${f.prices ? `<div class="row"><span>Sous total</span><span>${eur(totals.subtotal)}</span></div>` : ""}
    ${f.prices && Number(o.delivery_fee) > 0 ? `<div class="row"><span>Livraison</span><span>${eur(o.delivery_fee)}</span></div>` : ""}
    ${f.prices && Number(o.service_fee) > 0 ? `<div class="row"><span>Frais de service</span><span>${eur(o.service_fee)}</span></div>` : ""}
    ${f.prices && Number(o.discount) > 0 ? `<div class="row"><span>Remise${o.promo_code ? ` ${esc(o.promo_code)}` : ""}</span><span>-${eur(o.discount)}</span></div>` : ""}
    ${f.prices ? vatRows.map((v) => `<div class="row"><span>TVA (${vatRateLabel(v.rate)} incluse)</span><span>${eur(v.vat)}</span></div>`).join("") : ""}
    ${f.prices ? `<div class="row l"><span>TOTAL</span><span>${eur(totals.total)}</span></div>` : ""}
    ${kind === "receipt" ? receiptTenderLines(o).map((l) => `<div>${esc(l)}</div>`).join("") : ""}
    ${kind === "receipt" ? receiptIntegrityLines(o).map((l) => `<div class="c">${esc(l)}</div>`).join("") : ""}
    ${f.prices && kind === "receipt" && vatRows.length ? `<table class="vat"><tr><th>Taux</th><th>HT</th><th>TVA</th><th>TTC</th></tr>${vatRows.map((v) => `<tr><td>${vatRateLabel(v.rate)}</td><td>${eur(v.ht)}</td><td>${eur(v.vat)}</td><td>${eur(v.ttc)}</td></tr>`).join("")}${vatRows.length > 1 ? `<tr class="tot"><td>Total</td><td>${eur(vatRows.reduce((s, v) => s + v.ht, 0))}</td><td>${eur(totals.vat)}</td><td>${eur(totals.total)}</td></tr>` : ""}</table>` : ""}
    ${f.paid ? `<div class="box"><span><span class="ck">${isPaid(o) ? "✓" : ""}</span>Payé</span><span><span class="ck">${isPaid(o) ? "" : "✓"}</span>Impayé</span></div>` : ""}
    ${f.qc && kind === "kitchen" ? `<hr><div class="l">Contrôle emballage</div><div><span class="ck"></span>Articles conformes</div><div><span class="ck"></span>Tous les articles</div><div><span class="ck"></span>Couverts / sauces</div><div>Visa :</div><div class="sig"></div>` : ""}
    ${kind === "receipt" ? `<hr><div class="c"><b>${settlementNote(o)}</b></div><div class="c">Merci de votre commande !</div>` : ""}
    ${invoiceQr ? `<div class="qr"><div class="l">${INVOICE_QR_TITLE}</div>${qrSvg(invoiceQr, width === 80 ? 34 : 28)}<div>${esc(INVOICE_QR_HINT)}</div></div>` : ""}
    <div class="promo">Commande en ligne:<br>${soft(esc(ticketWebsite(shop)))}</div>
    <div class="c l">${esc(restaurant.toUpperCase())}</div>
    ${shop.address ? `<div class="c">${esc(shop.address)}</div>` : ""}
    ${shop.phone ? `<div class="c">${esc(shop.phone)}</div>` : ""}
    ${legal.map((l) => `<div class="c legal">${esc(l)}</div>`).join("")}
    <div class="c" style="margin-top:6px">${new Date().toLocaleString("fr-FR")}</div>
  </body></html>`;
}

export function receiptIntegrityLines(o: Pick<TicketOrder, "source" | "pos_fiscal_hash" | "created_at">): string[] {
  if (o.source !== "pos") return [];
  const short = shortReceiptHash(o.pos_fiscal_hash);
  return [...(o.created_at ? [`Vente : ${new Date(o.created_at).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`] : []), short ? `Contrôle SHA-256 : ${short}` : "Ticket antérieur au chaînage", `Logiciel ${POS_SOFTWARE_VERSION}`, "Caisse non certifiée — conformité non attestée"];
}

export function receiptTenderLines(o: Pick<TicketOrder, "pos_tender" | "pos_payments" | "pos_discount" | "currency">): string[] {
  const eur = (n: unknown) => ticketMoney(n, o.currency ?? "EUR");
  if (o.pos_payments?.length) return [...(o.pos_discount ? [`Motif remise : ${o.pos_discount.reason}`] : []), ...o.pos_payments.flatMap((t) => [ `${t.method === "cash" ? "Espèces" : t.method === "card" ? "Carte bancaire" : "Titres restaurant"} : ${eur(t.amount)}`, ...(t.method === "cash" ? [`Remis : ${eur(t.given)}`, `Rendu : ${eur(t.change)}`] : [])])];
  const t = o.pos_tender;
  if (!t) return [];
  return [t.method === "cash" ? "Espèces" : t.method === "card" ? "Carte bancaire" : "Titres restaurant", ...(t.method === "cash" ? [`Remis : ${eur(t.given)}`, `Rendu : ${eur(t.change)}`] : [])];
}

/** Imprime directement sur l'imprimante ESC/POS de l'appareil si elle est configurée, sinon via le navigateur. */
export async function printTickets(o: TicketOrder, kinds: TicketKind[], shopIn: TicketShop | string, width: TicketWidth = getTicketWidth(), fields?: TicketFieldsIn): Promise<boolean> {
  const { getPrinter, sendToPrinter } = await import("./printer");
  const p = getPrinter();
  if (p) {
    const { ticketEscpos } = await import("./escpos");
    const shop = typeof shopIn === "string" ? { name: shopIn } : shopIn;
    try { for (const k of kinds) await sendToPrinter(p, ticketEscpos(o, k, width, shop, fields)); return true; }
    catch (e) { console.warn("Impression directe échouée", e); return false; }
  }
  return printBrowser(o, kinds, shopIn, width, fields);
}

/** Un travail d'impression par ticket : les pilotes thermiques coupent le papier en fin de travail. */
async function printBrowser(o: TicketOrder, kinds: TicketKind[], shop: TicketShop | string, width: TicketWidth, fields?: TicketFieldsIn): Promise<boolean> {
  let ok = true;
  for (const k of kinds) ok = (await printHtmlJob(ticketHtml(o, k, width, shop, fields))) && ok;
  return ok;
}

function printHtmlJob(html: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const fr = document.createElement("iframe");
      fr.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
      document.body.appendChild(fr);
      const d = fr.contentDocument;
      const w = fr.contentWindow;
      if (!d || !w) { fr.remove(); return resolve(false); }
      d.open(); d.write(html); d.close();
      setTimeout(() => {
        let ok = true;
        try { w.focus(); w.print(); } catch { ok = false; }
        setTimeout(() => fr.remove(), 60_000);
        // Laisse le spouleur clôturer le travail (et couper) avant le ticket suivant.
        setTimeout(() => resolve(ok), 800);
      }, 250);
    } catch { resolve(false); }
  });
}

/** Commande fictive pour l'aperçu et le ticket de test. */
export function sampleOrder(): TicketOrder {
  const now = new Date().toISOString();
  return {
    order_number: 999, customer_name: "Client test", phone: "06 00 00 00 00", mode: "pickup", slot: now, created_at: now,
    items: [
      { name: "Wok poulet", qty: 2, total: 25.8, category: "Woks signatures", details: ["Base : Nouilles sautées"], selected_options: [{ name: "Sauce piquante", price: 1 }] },
      { name: "California saumon", qty: 1, total: 6.5, category: "California x8", details: ["Choix : Sans sésame"], allergens: ["poissons", "sesame", "soja"] },
    ],
    notes: "TICKET DE TEST", total: 30.3, payment_method: "on_site", source: "web",
  };
}
