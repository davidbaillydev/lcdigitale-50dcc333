/** Agent « Factures automatiques » : règles pures (qui reçoit un lien, quand on se tait), partagées par le serveur et les tests. */
import { emailButton, emailLayout, escHtml, type EmailBrand } from "./email-layout";
import { orderSettled } from "./invoice-link";

export type AgentCategory = "invoice_request" | "complaint_refund" | "other";
export type Extracted = { category: AgentCategory; orderNumbers: number[]; amount: number | null; date: string | null; restaurant: string | null };
export type AgentOrder = {
  id: string; restaurant_id: string; order_number: number; total: number | string; created_at: string; email: string | null;
  is_test: boolean; status: string; payment_status: string | null; currency: string; invoice_code: string; first_name?: string | null;
};
export type AgentStatus = "processing" | "replying" | "replied" | "uncertain" | "pending" | "ignored" | "duplicate" | "resolved";

/** Mots qui font remonter un message vers l'analyse ; le tri réel est fait ensuite. */
export const AGENT_KEYWORDS = ["facture", "factures", "duplicata", "justificatif", "\"note de frais\"", "ticket", "reçu"];
export const OWN_ORDERS_DAYS = 90;
export const MAX_LINKS = 5;

export function parseAddress(header: string | null | undefined): { email: string; name: string } {
  const raw = (header ?? "").trim();
  const m = raw.match(/^(.*?)<\s*([^<>\s]+@[^<>\s]+)\s*>\s*$/);
  const email = (m ? m[2]! : raw).trim().toLowerCase();
  const name = (m ? m[1]! : "").trim().replace(/^"|"$/g, "");
  return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(email) ? { email, name } : { email: "", name };
}
export const addressesIn = (header: string | null | undefined) => (header ?? "").toLowerCase().match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/g) ?? [];

type Headers = Record<string, string | undefined>;
/** Messages de robots, de listes ou de notre propre domaine : jamais de réponse, jamais de signalement. */
export function automatedSender(from: string, h: Headers, ownDomain = "lcdigitale.fr"): boolean {
  if (!from || from.endsWith(`@${ownDomain}`)) return true;
  if (/^(no-?reply|ne-?pas-?repondre|mailer-daemon|postmaster|notifications?|bounce|newsletter)[^@]*@/.test(from)) return true;
  const auto = (h["auto-submitted"] ?? "").toLowerCase();
  if (auto && auto !== "no") return true;
  if (h["list-unsubscribe"] || h["list-id"] || h["x-autoreply"] || h["x-autorespond"]) return true;
  return /^(bulk|junk|list|auto_reply)$/i.test((h["precedence"] ?? "").trim());
}

const parisDay = (iso: string) => new Date(iso).toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
const sameAmount = (a: number | string, b: number) => Math.abs(Number(a) - b) < 0.011;
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Nom cité par le client → un seul restaurant, sinon aucun. */
export function resolveRestaurant(hint: string | null, restaurants: { id: string; name: string }[]): string | null {
  const h = norm(hint ?? "");
  if (h.length < 3) return null;
  const hits = restaurants.filter((r) => { const n = norm(r.name); return n === h || n.includes(h) || h.includes(n); });
  return hits.length === 1 ? hits[0]!.id : null;
}

export type Match =
  | { found: true; via: "email" | "ticket"; orders: AgentOrder[] }
  | { found: false; reason: string };

/**
 * Un lien de facture ne part que dans deux cas :
 * - l'expéditeur est l'adresse enregistrée sur la commande ;
 * - la commande n'a aucune adresse (borne, caisse, téléphone) et l'expéditeur cite son numéro ET son montant exact,
 *   comme sur le ticket qu'il a en main, sans ambiguïté possible.
 * Jamais la facture d'une commande rattachée à l'adresse de quelqu'un d'autre.
 */
export function matchOrders(input: { sender: string; restaurantId: string | null; extracted: Extracted; orders: AgentOrder[]; now?: number }): Match {
  const { sender, restaurantId, extracted: x } = input;
  const now = input.now ?? Date.now();
  const usable = input.orders.filter((o) => !o.is_test && o.currency === "EUR" && (!restaurantId || o.restaurant_id === restaurantId));
  const narrowed = (list: AgentOrder[]) => list
    .filter((o) => !x.orderNumbers.length || x.orderNumbers.includes(o.order_number))
    .filter((o) => x.amount == null || sameAmount(o.total, x.amount))
    .filter((o) => !x.date || parisDay(o.created_at) === x.date);
  const precise = x.orderNumbers.length > 0 || x.amount != null || !!x.date;

  const own = usable.filter((o) => (o.email ?? "").trim().toLowerCase() === sender);
  const ownHits = precise ? narrowed(own) : own.filter((o) => now - Date.parse(o.created_at) < OWN_ORDERS_DAYS * 86_400_000);
  if (ownHits.length) {
    const settled = ownHits.filter(orderSettled).sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, MAX_LINKS);
    return settled.length ? { found: true, via: "email", orders: settled } : { found: false, reason: "Commande retrouvée, mais pas encore réglée ou annulée." };
  }

  if (x.orderNumbers.length && x.amount != null) {
    const hits = narrowed(usable);
    const anonymous = hits.filter((o) => !(o.email ?? "").trim());
    if (hits.length === 1 && anonymous.length === 1) {
      return orderSettled(anonymous[0]!) ? { found: true, via: "ticket", orders: anonymous } : { found: false, reason: "Commande retrouvée, mais pas encore réglée ou annulée." };
    }
    if (hits.length > 1) return { found: false, reason: "Plusieurs commandes correspondent : restaurant à préciser." };
    if (hits.length === 1) return { found: false, reason: "La commande est enregistrée avec une autre adresse e-mail que celle de l'expéditeur." };
  }
  return { found: false, reason: precise ? "Aucune commande ne correspond aux informations données." : "Aucune commande à cette adresse ; ni numéro ni montant dans le message." };
}

export type ReplyLink = { orderNumber: number; date: string; total: number | string; url: string };
const euro = (n: number | string) => Number(n).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const dayText = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric" });

export function invoiceReplyText(greeting: string, restaurant: string, links: ReplyLink[]) {
  return [
    greeting, "",
    links.length > 1 ? "Voici les liens vers vos factures :" : "Voici le lien vers votre facture :",
    ...links.map((l) => `- Commande n° ${l.orderNumber} du ${dayText(l.date)} (${euro(l.total)}) : ${l.url}`), "",
    "Sur cette page, vous pouvez télécharger la facture en PDF et, si besoin, y ajouter le nom et le SIREN de votre société.", "",
    "Ce n'est pas la bonne commande ? Répondez à ce message : une personne prendra le relais.", "",
    `${restaurant} — réponse automatique`,
  ].join("\r\n");
}
export function invoiceReplyHtml(greeting: string, brand: EmailBrand, links: ReplyLink[]) {
  const color = brand.color ?? "#007af5";
  const one = links.length === 1 ? links[0]! : null;
  return emailLayout(brand, {
    preheader: one ? `Votre facture, commande n° ${one.orderNumber}` : "Vos factures",
    title: one ? "Votre facture est prête" : "Vos factures sont prêtes",
    body: `<p style="margin:0 0 12px">${escHtml(greeting)}</p>
${one
  ? `<p style="margin:0 0 12px">Voici le lien vers la facture de votre commande <b>n° ${one.orderNumber}</b> du ${escHtml(dayText(one.date))} (${escHtml(euro(one.total))}).</p>${emailButton(one.url, "Ouvrir ma facture", color)}`
  : `<p style="margin:0 0 12px">Voici les liens vers vos factures :</p><ul style="margin:0 0 12px;padding-left:18px">${links.map((l) => `<li style="margin-bottom:6px"><a href="${escHtml(l.url)}" style="color:${color}">Commande n° ${l.orderNumber} du ${escHtml(dayText(l.date))}</a> — ${escHtml(euro(l.total))}</li>`).join("")}</ul>`}
<p style="margin:12px 0 0">Sur cette page, vous pouvez télécharger la facture en PDF et, si besoin, y ajouter le nom et le SIREN de votre société.</p>`,
    footer: "Réponse automatique. Ce n'est pas la bonne commande ? Répondez à ce message : une personne prendra le relais.",
  });
}

const b64 = (s: string) => btoa(Array.from(new TextEncoder().encode(s), (b) => String.fromCharCode(b)).join(""));
const mimeHeader = (v: string) => (/^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${b64(v)}?=`);
const oneLine = (v: string) => v.replace(/[\r\n]+/g, " ").trim();
/** Message RFC 2822 en réponse dans la même conversation, encodé pour l'envoi. */
export function rawReply(o: { to: string; subject: string; messageId?: string | undefined; references?: string | undefined; text: string; html: string; boundary: string }) {
  const subject = /^re\s*:/i.test(o.subject) ? o.subject : `Re: ${o.subject || "votre demande"}`;
  const mail = [
    `To: ${oneLine(o.to)}`, `Subject: ${mimeHeader(oneLine(subject))}`,
    ...(o.messageId ? [`In-Reply-To: ${oneLine(o.messageId)}`, `References: ${oneLine([o.references, o.messageId].filter(Boolean).join(" "))}`] : []),
    "Auto-Submitted: auto-replied", "MIME-Version: 1.0", `Content-Type: multipart/alternative; boundary="${o.boundary}"`, "",
    `--${o.boundary}`, 'Content-Type: text/plain; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", b64(o.text).replace(/(.{76})/g, "$1\r\n"),
    `--${o.boundary}`, 'Content-Type: text/html; charset="UTF-8"', "Content-Transfer-Encoding: base64", "", b64(o.html).replace(/(.{76})/g, "$1\r\n"),
    `--${o.boundary}--`,
  ].join("\r\n");
  return b64(mail).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[] };
const decode = (data: string) => new TextDecoder().decode(Uint8Array.from(atob(data.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));
/** Texte lisible d'un message : partie texte, sinon HTML sans balises ; citations de réponses précédentes retirées. */
export function messageText(payload: Part | undefined, max = 3000): string {
  const find = (p: Part | undefined, type: string): string | null => {
    if (!p) return null;
    if (p.mimeType === type && p.body?.data) { try { return decode(p.body.data); } catch { return null; } }
    for (const c of p.parts ?? []) { const t = find(c, type); if (t) return t; }
    return null;
  };
  const html = find(payload, "text/html");
  const text = find(payload, "text/plain") ?? (html ? html.replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&") : "");
  const lines = text.split(/\r?\n/);
  const cut = lines.findIndex((l) => /^\s*>/.test(l) || /^(Le .{5,80} a écrit\s*:|On .{5,80} wrote:|-{3,}\s*Message d'origine)/i.test(l.trim()));
  return (cut > 0 ? lines.slice(0, cut) : lines).join("\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
}
