import type { InvoiceData } from "./invoice";

type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];
const r2 = (n: number) => Math.round(n * 100) / 100;
const TENDER: Record<string, string> = { cash: "Espèces", card: "Carte bancaire", meal_voucher: "Titres restaurant" };
/** Moyen de paiement imprimé sur la facture : règlements réels de la caisse quand ils sont connus. */
export function paymentLabel(o: { payment_method: string; pos_payments?: unknown }): string {
  const tenders = Array.isArray(o.pos_payments) ? (o.pos_payments as { method?: string }[]).map((t) => TENDER[t.method ?? ""]).filter((x): x is string => !!x) : [];
  return tenders.length ? [...new Set(tenders)].join(" + ") : PAY[o.payment_method] ?? o.payment_method;
}
const PAY: Record<string, string> = { online: "Carte bancaire en ligne (Stripe/PayPal/Lyra)", on_site: "Sur place (CB ou espèces)", counter: "Comptoir (CB ou espèces)", card_terminal: "Carte bancaire (TPE)" };

/** Émet ou retrouve la facture d'une commande (service role, appelant déjà vérifié). */
export async function issueForOrder(admin: Admin, orderId: string) {
  const { data: existing } = await admin.from("restaurant_invoices").select("number, issued_at, data, buyer_b2b, buyer_b2b_updated_at").eq("order_id", orderId).maybeSingle();
  if (existing) return existing as unknown as import("./invoice").Invoice;
  const { data: o } = await admin.from("orders").select("id, currency, is_test, order_number, restaurant_id, customer_name, email, address, postal_code, city, table_label, room_label, items, delivery_fee, service_fee, discount, promo_code, total, payment_method, payment_status, payment_ref, status, created_at, slot, billing, pos_payments").eq("id", orderId).maybeSingle();
  if (!o) throw new Error("Commande introuvable");
  if (o.currency !== "EUR") throw new Error("Facturation locale non encore disponible pour cette devise.");
  if (o.is_test) throw new Error("CB Test (Admin) : aucune facture, aucun encaissement.");
  if (o.payment_status !== "paid" && ["awaiting_payment", "cancelled", "pending_approval", "new"].includes(o.status)) throw new Error("Facture disponible une fois la commande confirmée.");
  const { data: r } = await admin.from("restaurants").select("name, address, city, phone, email, legal, logo_url").eq("id", o.restaurant_id).single();
  if (!r) throw new Error("Restaurant introuvable");
  const legal = (r.legal ?? {}) as Record<string, string>;
  if (!legal["company"] || !legal["siret"]) throw new Error("Facturation indisponible : informations légales de l'établissement incomplètes.");
  const def = Math.min(Math.max(Number(String(legal["vatRate"] ?? "10").replace(",", ".")) || 10, 0), 30);
  const items = o.items as { name: string; qty: number; unit: number; total: number; details?: string[]; vatRate?: number; size?: { name: string }; selected_options?: { name: string; price: number }[] }[];
  const lines = [
    ...items.map((i) => ({ name: i.name + (i.size ? ` — ${i.size.name}` : "") + ([...(i.details ?? []), ...(i.selected_options ?? []).map((o) => `+ ${o.name}`)].length ? ` (${[...(i.details ?? []), ...(i.selected_options ?? []).map((o) => `+ ${o.name}`)].join(", ")})` : ""), qty: i.qty, unitTTC: Number(i.unit), totalTTC: Number(i.total), vatRate: i.vatRate ?? def })),
    ...(Number(o.delivery_fee) > 0 ? [{ name: "Frais de livraison", qty: 1, unitTTC: Number(o.delivery_fee), totalTTC: Number(o.delivery_fee), vatRate: def }] : []),
    ...(Number(o.service_fee) > 0 ? [{ name: "Frais de service", qty: 1, unitTTC: Number(o.service_fee), totalTTC: Number(o.service_fee), vatRate: def }] : []),
    ...(Number(o.discount) > 0 ? [{ name: `Remise${o.promo_code ? ` ${o.promo_code}` : ""}`, qty: 1, unitTTC: -Number(o.discount), totalTTC: -Number(o.discount), vatRate: def }] : []),
  ];
  const by = new Map<number, number>();
  for (const l of lines) by.set(l.vatRate, (by.get(l.vatRate) ?? 0) + l.totalTTC);
  const vatBreakdown = [...by.entries()].sort((a, b) => a[0] - b[0]).map(([rate, ttc]) => { const ht = r2(ttc / (1 + rate / 100)); return { rate, ht, vat: r2(ttc - ht), ttc: r2(ttc) }; });
  const ht = r2(vatBreakdown.reduce((s, v) => s + v.ht, 0));
  const ttc = Number(o.total);
  const where = o.table_label ? `Table ${o.table_label}` : o.room_label ? `Chambre ${o.room_label}` : [o.address, o.postal_code, o.city].filter(Boolean).join(" ");
  const snapshot: InvoiceData = {
    seller: { company: legal["company"], form: legal["form"] ?? "", capital: legal["capital"] ?? "", siret: legal["siret"], rcs: legal["rcs"] ?? "", vat: legal["vat"] ?? "", seat: legal["seat"] ?? "", tradeName: r.name, address: r.address ?? "", city: r.city ?? "", phone: r.phone ?? "", email: r.email ?? "", logo: r.logo_url ?? "" },
    buyer: (() => { const b = o.billing as Record<string, string> | null; return b?.["siren"] ? { name: b["company"]!, email: b["email"] || (o.email ?? ""), address: `${b["address"]}, ${b["postalCode"]} ${b["city"]}`, siren: b["siren"], vatNumber: b["vatNumber"] || "", contact: o.customer_name } : { name: o.customer_name, email: o.email ?? "", address: where }; })(),
    orderNumber: o.order_number, orderId: o.id, orderDate: o.created_at, serviceDate: o.slot,
    lines, vatRate: def, vatBreakdown, totalHT: ht, totalVAT: r2(ttc - ht), totalTTC: ttc,
    // Une commande remise au client est réglée, y compris au comptoir, au retrait ou à la livraison.
    paid: o.payment_status === "paid" || o.status === "done", paymentMethod: o.payment_method, paymentLabel: paymentLabel(o),
  };
  const { data: inv, error } = await admin.rpc("issue_invoice", { _order_id: o.id, _restaurant_id: o.restaurant_id, _data: snapshot as never });
  if (error || !inv) { console.error(error); throw new Error("Impossible d'émettre la facture."); }
  const row = inv as unknown as { number: string; issued_at: string; data: InvoiceData };
  return { number: row.number, issued_at: row.issued_at, data: row.data };
}


const CODE_COLS = "id, restaurant_id, is_test, status, payment_status, created_at, currency, order_number, email, invoice_link_email_at, restaurants(slug, name, email, brand, logo_url, address, city, phone)";
export type InvoiceAccess =
  | { state: "ready"; invoice: import("./invoice").Invoice; restaurant: string; buyerEditable: boolean }
  | { state: "waiting" | "unavailable" | "unknown"; restaurant?: string; message: string };

/** Lecture publique par le code secret du ticket : uniquement la facture de cette commande, une fois réglée. */
export async function invoiceByCode(admin: Admin, slug: string, code: string): Promise<InvoiceAccess> {
  const { INVOICE_CODE, invoiceCodeExpired, orderSettled } = await import("./invoice-link");
  const unknown: InvoiceAccess = { state: "unknown", message: "Ce lien de facture n'est pas reconnu ou n'est plus valable." };
  if (!INVOICE_CODE.test(code)) return unknown;
  const { data: o } = await admin.from("orders").select(CODE_COLS).eq("invoice_code", code).maybeSingle();
  const r = o?.restaurants as unknown as { slug: string; name: string } | null | undefined;
  if (!o || !r || r.slug !== slug || o.is_test || invoiceCodeExpired(o.created_at)) return unknown;
  const { data: existing } = await admin.from("restaurant_invoices").select("id").eq("order_id", o.id).maybeSingle();
  if (!existing && !orderSettled(o)) {
    return ["cancelled", "no_show"].includes(o.status)
      ? { state: "unavailable", restaurant: r.name, message: "Cette commande a été annulée : aucune facture n'est disponible." }
      : { state: "waiting", restaurant: r.name, message: "Votre facture sera disponible dès que la commande sera réglée. Revenez sur cette page après votre passage en caisse." };
  }
  try {
    const invoice = await issueForOrder(admin, o.id);
    return { state: "ready", invoice, restaurant: r.name, buyerEditable: !invoice.buyer_b2b && !invoice.data.buyer.siren && !invoice.data.creditNote };
  } catch (e) {
    return { state: "unavailable", restaurant: r.name, message: e instanceof Error ? e.message : "Facture indisponible." };
  }
}

/** Société renseignée par le client lui-même : une seule fois, jamais par-dessus une identité déjà saisie. */
export async function setBuyerByCode(admin: Admin, slug: string, code: string, buyer: import("./invoice").B2BBuyer) {
  const access = await invoiceByCode(admin, slug, code);
  if (access.state !== "ready") throw new Error(access.message);
  if (!access.buyerEditable) throw new Error("Les coordonnées de facturation sont déjà enregistrées. Pour une correction, contactez le restaurant.");
  const at = new Date().toISOString();
  const { data, error } = await admin.from("restaurant_invoices").update({ buyer_b2b: buyer as never, buyer_b2b_updated_at: at }).eq("number", access.invoice.number).eq("order_id", access.invoice.data.orderId ?? "").is("buyer_b2b", null).select("id");
  if (error) throw new Error("Enregistrement impossible");
  if (!data?.length) throw new Error("Les coordonnées de facturation sont déjà enregistrées. Pour une correction, contactez le restaurant.");
  return { ...access.invoice, buyer_b2b: buyer, buyer_b2b_updated_at: at };
}

/**
 * « Retrouver ma facture » : n'écrit qu'à l'adresse enregistrée sur la commande, au plus une fois par délai,
 * et ne dit jamais à l'appelant si une commande correspond.
 */
export async function sendInvoiceLinks(admin: Admin, input: { slug: string; email: string; orderNumber: number }, origin?: string | null) {
  const { orderSettled, invoiceCodeExpired, invoiceUrl, INVOICE_LINK_COOLDOWN_MIN } = await import("./invoice-link");
  const { brevo, brevoReady } = await import("./order-email.server");
  if (!brevoReady()) return;
  const { data: r } = await admin.from("restaurants").select("id, slug, name, email, brand, logo_url, address, city, phone").eq("slug", input.slug).maybeSingle();
  if (!r) return;
  const email = input.email.trim().toLowerCase();
  const { data: orders } = await admin.from("orders").select("id, order_number, is_test, status, payment_status, created_at, currency, email, first_name, customer_name, total, invoice_code")
    .eq("restaurant_id", r.id).eq("order_number", input.orderNumber).eq("is_test", false).order("created_at", { ascending: false }).limit(5);
  const { trustedOrigin } = await import("./trusted-origin");
  let base = "https://restaurant.lcdigitale.fr";
  try { base = trustedOrigin(origin); } catch { /* origine inconnue : domaine principal */ }
  const { invoiceLinkHtml } = await import("./email-templates");
  for (const o of orders ?? []) {
    if ((o.email ?? "").trim().toLowerCase() !== email || o.currency !== "EUR" || !orderSettled(o) || invoiceCodeExpired(o.created_at)) continue;
    const before = new Date(Date.now() - INVOICE_LINK_COOLDOWN_MIN * 60_000).toISOString();
    const { data: claimed } = await admin.from("orders").update({ invoice_link_email_at: new Date().toISOString() }).eq("id", o.id).or(`invoice_link_email_at.is.null,invoice_link_email_at.lt.${before}`).select("id");
    if (!claimed?.length) continue;
    const html = invoiceLinkHtml({ order_number: o.order_number, first_name: o.first_name, customer_name: o.customer_name }, { ...r, brand: r.brand as { accent?: string } | null }, invoiceUrl(r.slug, o.invoice_code, base));
    await brevo({ sender: { email: "contact@lcdigitale.fr", name: r.name }, ...(r.email ? { replyTo: { email: r.email, name: r.name } } : {}), to: [{ email: o.email!, name: o.customer_name }], subject: `${r.name} — votre facture, commande n° ${o.order_number}`, htmlContent: html }, "invoice-link");
  }
}
