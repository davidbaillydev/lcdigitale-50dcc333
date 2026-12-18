// Encodeur ESC/POS : transforme une commande en octets pour imprimante thermique.
import { moneyDecimals } from "./money";
import { ticketMoney, kioskTicketLines, type KioskTicketContext } from "./ticket";
import { allergenLabel } from "./allergens";
import { ticketLegalLines, vatRateLabel } from "./ticket-vat";
import { INVOICE_QR_HINT, INVOICE_QR_TITLE, ticketInvoiceUrl } from "./invoice-link";
import { receiptIntegrityLines, receiptTenderLines, ticketVat, isPaid, isPreorder, itemTitle, modeLabel, payLabel, settlementNote, ticketCustomer, ticketDeliveryLines, ticketFields, ticketOptions, ticketTiming, ticketTotals, ticketWebsite, type TicketFieldsIn, type TicketKind, type TicketOrder, type TicketShop, type TicketWidth } from "./ticket";

const CP858: Record<string, number> = {
  "Ç": 0x80, "ü": 0x81, "é": 0x82, "â": 0x83, "ä": 0x84, "à": 0x85, "ç": 0x87, "ê": 0x88, "ë": 0x89, "è": 0x8a,
  "ï": 0x8b, "î": 0x8c, "Ä": 0x8e, "É": 0x90, "ô": 0x93, "ö": 0x94, "û": 0x96, "ù": 0x97, "Ö": 0x99, "Ü": 0x9a,
  "°": 0xf8, "€": 0xd5, "×": 0x9e,
};

class Enc {
  b: number[] = [];
  constructor(private lineSpacing = 30) {}
  raw(...n: number[]) { this.b.push(...n); return this; }
  text(s: string) {
    const clean = s.replace(/[\u00a0\u202f]/g, " ").replace(/[’‘‛`´]/g, "'").replace(/[“”]/g, '"').replace(/œ/g, "oe").replace(/Œ/g, "OE");
    for (const ch of clean) {
      const c = ch.charCodeAt(0);
      if (c < 128) this.b.push(c);
      else if (CP858[ch] != null) this.b.push(CP858[ch]);
      else { const n = ch.normalize("NFD").replace(/[\u0300-\u036f]/g, ""); this.b.push(n.charCodeAt(0) < 128 ? n.charCodeAt(0) : 0x3f); }
    }
    return this;
  }
  line(s = "") { return this.text(s).raw(0x0a); }
  align(a: 0 | 1 | 2) { return this.raw(0x1b, 0x61, a); }
  bold(on: boolean) { return this.raw(0x1b, 0x45, on ? 1 : 0); }
  size(w: 1 | 2, h: 1 | 2) {
    // A doubled glyph needs a taller paper advance, including inside inverse bands.
    return this.raw(0x1d, 0x21, ((w - 1) << 4) | (h - 1), 0x1b, 0x33, h === 2 ? 60 : this.lineSpacing);
  }
  inverse(on: boolean) { return this.raw(0x1d, 0x42, on ? 1 : 0); }
  font(b: boolean) { return this.raw(0x1b, 0x4d, b ? 1 : 0); }
  /** QR natif (GS ( k, modèle 2, correction M) : le contenu reste en ASCII. */
  qr(data: string, module: number) {
    const bytes = [...data].map((c) => c.charCodeAt(0) & 0x7f);
    const len = bytes.length + 3;
    return this.raw(0x1d, 0x28, 0x6b, 4, 0, 0x31, 0x41, 0x32, 0)
      .raw(0x1d, 0x28, 0x6b, 3, 0, 0x31, 0x43, module)
      .raw(0x1d, 0x28, 0x6b, 3, 0, 0x31, 0x45, 0x31)
      .raw(0x1d, 0x28, 0x6b, len & 0xff, len >> 8, 0x31, 0x50, 0x30, ...bytes)
      .raw(0x1d, 0x28, 0x6b, 3, 0, 0x31, 0x51, 0x30);
  }
}



function wrap(s: string, cols: number): string[] {
  const out: string[] = []; let cur = "";
  for (const w of s.split(/\s+/)) {
    if (w.length > cols) {
      if (cur) { out.push(cur); cur = ""; }
      for (let i = 0; i < w.length; i += cols) out.push(w.slice(i, i + cols));
      continue;
    }
    if ((cur + " " + w).trim().length > cols) { if (cur) out.push(cur); cur = w; } else cur = (cur + " " + w).trim();
  }
  if (cur) out.push(cur);
  return out.length ? out : [""];
}
const lr = (l: string, r: string, cols: number) => { const sp = cols - l.length - r.length; return sp > 0 ? l + " ".repeat(sp) + r : `${l} ${r}`; };

export function ticketEscpos(o: TicketOrder, kind: TicketKind, width: TicketWidth, shop: TicketShop, fieldsIn?: TicketFieldsIn, kioskContext?: KioskTicketContext): Uint8Array {
  const currency = o.currency ?? "EUR";
  const eur = (n: unknown) => ticketMoney(n, currency);
  const xlarge = fieldsIn?.textSize === "xlarge";
  const large = fieldsIn?.textSize === "large" || xlarge;
  const compact = fieldsIn?.textSize === "compact";
  const fontB = compact || fieldsIn?.font === "condensed";
  const cols = fontB ? (width === 80 ? 64 : 42) : (width === 80 ? 48 : 32);
  const itemCols = cols;
  // Double hauteur (largeur normale : aucun mot coupé) pour les lignes de lecture en Grand et Très grand.
  const tall = () => { if (large) e.size(1, 2); };
  const flat = () => { if (large) e.size(1, 1); };
  const f = ticketFields(kind, fieldsIn);
  const totals = ticketTotals(o, shop);
  const timing = ticketTiming(o);
  const spacing = compact ? 26 : xlarge ? 40 : large ? 36 : 32; // échelle aérée et harmonieuse
  const e = new Enc(spacing).raw(0x1b, 0x40, 0x1b, 0x74, 19).font(fontB);
  e.raw(0x1b, 0x33, spacing);
  const hr = "-".repeat(cols);
  e.align(1);
  e.bold(true);
  (isPreorder(kind, o) ? e.line("BON DE PRE-COMMANDE").line("A REGLER EN CAISSE") : e.line(kind === "kitchen" ? "TICKET CUISINE" : "TICKET CLIENT")).bold(false).line(hr);
  if (kind === "receipt" && o.duplicate) e.align(1).bold(true).line("*** DUPLICATA ***").bold(false).align(0);
  e.bold(true).size(2, 2).line(`N° ${kind === "receipt" ? o.pos_receipt_number ?? o.order_number : o.order_number}`).size(1, 1).align(0);
  if (kind === "receipt" && o.pos_receipt_number != null) e.line(`Commande n° ${o.order_number}`);
  const identity = kioskTicketLines(o, kind, kioskContext);
  if (identity.length) {
    e.align(1).bold(true).size(1, 2);
    identity.forEach((s) => wrap(s.replace(/œ/g, "oe").replace(/Œ/g, "OE"), cols).forEach((l) => e.line(l)));
    e.size(1, 1).align(0);
  }
  // Bandes noires hautes : double hauteur (largeur normale, aucun mot coupé), espace autour.
  const band = (text: string) => {
    e.raw(0x1b, 0x4a, 10); // petit espace au-dessus de la bande
    e.size(1, 2).inverse(true);
    wrap(text, cols - 2).forEach((l) => e.line(` ${l}`.padEnd(cols)));
    e.inverse(false).size(1, 1);
    e.raw(0x1b, 0x4a, 16); // espace aéré sous la bande
  };
  e.align(0).bold(true);
  band(modeLabel(o.mode) + (o.source === "kiosk" ? " - BORNE" : o.source === "phone" ? " - TEL IA" : "") + (o.table_label ? ` - TABLE ${o.table_label}` : "") + (o.room_label ? ` - CHAMBRE ${o.room_label}` : ""));
  band(lr(timing.label, timing.value, cols - 2));
  band(payLabel(o.payment_method, isPaid(o), o.is_test));
  e.bold(false).line();
  if (f.customer && ticketCustomer(o).length) {
    e.bold(true).line("Informations clients:").bold(false);
    tall();
    for (const [label, value] of ticketCustomer(o)) {
      const lines = wrap(value, cols - 12);
      lines.forEach((v, i) => e.bold(true).line(lr(i === 0 ? label : "", v, cols)).bold(false));
    }
    flat();
  }
  for (const l of ticketDeliveryLines(o, shop)) {
    const lines = wrap(l, itemCols);
    tall();
    if (l.startsWith("Adresse:")) { e.bold(true); lines.forEach((x) => e.line(x)); e.bold(false); }
    else lines.forEach((x) => e.line(x));
    e.size(1, 1);
  }
  e.align(0).line().bold(true).line("Articles:").bold(false);
  for (const it of o.items) {
    e.bold(true);
    const right = f.prices && it.total != null ? eur(it.total) : "";
    const title = `${it.qty}x ${itemTitle(it)}`;
    if (xlarge) {
      // Double largeur + hauteur : moitié de colonnes, prix sur la dernière ligne s'il tient, sinon dessous.
      const half = Math.floor(itemCols / 2);
      const names = wrap(title, half);
      const last = names[names.length - 1] ?? "";
      const fits = !right || last.length + 1 + right.length <= half;
      e.size(2, 2);
      names.forEach((name, i) => e.line(right && fits && i === names.length - 1 ? lr(name, right, half) : name));
      if (right && !fits) e.line(right.padStart(half));
    } else {
      if (!compact) e.size(1, 2);
      const names = wrap(title, Math.max(1, itemCols - right.length - 1));
      names.forEach((name, i) => e.line(i === 0 ? lr(name, right, itemCols) : name));
    }
    e.size(1, 1).bold(!compact);
    tall();
    if (f.options) for (const d of ticketOptions(it, { ...shop, currency })) wrap(d, itemCols - 2).forEach((l) => e.line(`  ${l}`));
    flat();
    e.bold(false);
    if (f.allergens && it.allergens?.length) { e.bold(true); wrap(`  ! ALLERGENES : ${it.allergens.map((a) => allergenLabel(a).toUpperCase()).join(", ")}`, cols).forEach((l) => e.line(l)); e.bold(false); }
    e.raw(0x1b, 0x4a, compact ? 14 : 24); // respiration entre articles
  }
  const allAlg = [...new Set(o.items.flatMap((i) => i.allergens ?? []))];
  if (f.allergens && kind === "kitchen" && allAlg.length) { e.line(hr).bold(true); wrap(`ALLERGENES COMMANDE : ${allAlg.map(allergenLabel).join(", ")}`, cols).forEach((l) => e.line(l)); e.bold(false); }
  if (f.notes && o.notes) {
    const border = "=".repeat(itemCols);
    e.line(hr).bold(true).size(1, 1).line(border);
    tall();
    wrap(`! REMARQUE CLIENT : ${o.notes}`, itemCols).forEach((l) => e.line(l));
    e.size(1, 1).line(border).bold(false);
  }
  e.line(hr);
  tall();
  if (f.prices) e.line(lr("Sous total", eur(totals.subtotal), cols));
  if (f.prices && Number(o.delivery_fee) > 0) e.line(lr("Livraison", eur(o.delivery_fee), cols));
  if (f.prices && Number(o.service_fee) > 0) e.line(lr("Frais de service", eur(o.service_fee), cols));
  if (f.prices && Number(o.discount) > 0) e.line(lr(`Remise${o.promo_code ? ` ${o.promo_code}` : ""}`, `-${eur(o.discount)}`, cols));
  const vatRows = ticketVat(o, shop);
  if (f.prices) for (const v of vatRows) e.line(lr(`TVA (${vatRateLabel(v.rate)} incluse)`, eur(v.vat), cols));
  flat();
  if (f.prices) e.bold(true).size(1, 2).line(lr("TOTAL", eur(totals.total), itemCols)).size(1, 1).bold(false);
  if (kind === "receipt") receiptTenderLines(o).forEach((l) => e.line(l));
  if (kind === "receipt") receiptIntegrityLines(o).forEach((l) => wrap(l, cols).forEach((line) => e.line(line)));
  if (f.prices && kind === "receipt" && vatRows.length) {
    const w = Math.floor((cols - 6) / 3);
    const row = (a: string, b: string, c: string, d: string) => a.padEnd(6).slice(0, 6) + b.padStart(w) + c.padStart(w) + d.padStart(cols - 6 - 2 * w);
    const n = (x: number) => x.toFixed(moneyDecimals(currency)).replace(".", ",");
    e.line(hr).line(row("Taux", "HT", "TVA", "TTC"));
    for (const v of vatRows) e.line(row(vatRateLabel(v.rate).replace(" ", ""), n(v.ht), n(v.vat), n(v.ttc)));
    if (vatRows.length > 1) e.bold(true).line(row("Total", n(vatRows.reduce((s, v) => s + v.ht, 0)), n(totals.vat), n(totals.total))).bold(false);
  }
  if (f.paid) { const p = isPaid(o); e.line(hr).align(1).bold(true).line(`[${p ? "X" : " "}] PAYE    [${p ? " " : "X"}] IMPAYE`).bold(false).line(hr).align(0); }
  if (f.qc && kind === "kitchen") { e.line(hr).bold(true).line("CONTROLE EMBALLAGE").bold(false).line("[ ] Articles conformes").line("[ ] Tous les articles").line("[ ] Couverts / sauces").line("").line("Visa : " + ".".repeat(Math.max(4, cols - 7))); }
  if (kind === "receipt") { e.line(hr).align(1).bold(true); wrap(settlementNote(o).replace(/—/g, "-"), cols).forEach((l) => e.line(l)); e.bold(false).line("Merci de votre commande !"); }
  const invoiceQr = ticketInvoiceUrl(o, kind, shop);
  if (invoiceQr) {
    e.line(hr).align(1).bold(true).size(1, 2).line(INVOICE_QR_TITLE).size(1, 1).bold(false);
    e.qr(invoiceQr, width === 80 ? 6 : 4).line();
    wrap(INVOICE_QR_HINT, cols).forEach((l) => e.line(l));
  }
  e.line(hr).align(1).bold(true).line("Commande en ligne:");
  wrap(ticketWebsite(shop), cols).forEach((l) => e.line(l));
  e.line(hr).line().size(1, 2);
  wrap(shop.name.toUpperCase(), cols).forEach((l) => e.line(l));
  e.size(1, 1).bold(false);
  if (shop.address) wrap(shop.address, cols).forEach((l) => e.line(l));
  if (shop.phone) wrap(shop.phone, cols).forEach((l) => e.line(l));
  if (kind === "receipt") for (const l of ticketLegalLines(shop.legal, shop.name)) wrap(l.replace(/—/g, "-"), cols).forEach((x) => e.line(x));
  e.line(new Date().toLocaleString("fr-FR"));
  e.raw(0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x42, 0x00); // avance + coupe
  return new Uint8Array(e.b);
}

/** Impulsion tiroir sur broche 2 (ESC p), uniquement après un encaissement espèces. */
export function cashDrawerPulse(): Uint8Array {
  return new Uint8Array([0x1b, 0x70, 0, 25, 250]);
}

/** Rapport thermique dédié, sans imprimer l'écran de caisse. */
export function reportEscpos(lines: string[], width: TicketWidth): Uint8Array {
  const e = new Enc().raw(0x1b, 0x40, 0x1b, 0x74, 19);
  for (const line of lines) wrap(line, width === 80 ? 48 : 32).forEach((part) => e.line(part));
  return new Uint8Array(e.raw(10, 10, 10, 0x1d, 0x56, 0x42, 0).b);
}
