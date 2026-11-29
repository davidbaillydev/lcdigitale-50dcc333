// Commandes du site non acceptées en 5 minutes : passage en « manquée », remboursement automatique si payée en ligne, alertes client + restaurant.
import { issueAccessToken } from "./customer-access-core.server";
import { formatMoney, currencySchema } from "./money";
type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];
const GATEWAY = "https://connector-gateway.lovable.dev/brevo";
const BASE = "https://restaurant.lcdigitale.fr";

async function mail(to: string, name: string, senderName: string, subject: string, html: string) {
  if (!process.env["BREVO_API_KEY"] || !process.env["LOVABLE_API_KEY"]) return;
  const res = await fetch(`${GATEWAY}/smtp/email`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env["LOVABLE_API_KEY"]}`, "X-Connection-Api-Key": process.env["BREVO_API_KEY"] }, body: JSON.stringify({ sender: { email: "contact@lcdigitale.fr", name: senderName }, to: [{ email: to, name }], subject, htmlContent: html, headers: { "X-Mailin-Tag": "order-missed" } }) });
  if (!res.ok) console.error(`Brevo order-missed [${res.status}]: ${await res.text()}`);
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] ?? c));

type MissedOrder = {
  id: string; order_number: number; restaurant_id: string; total: number; currency: string;
  refunded_amount: number; payment_method: string; payment_status: string; payment_ref: string | null;
  is_test: boolean; email: string | null; customer_name: string;
  restaurants: { slug: string; name: string; email: string | null };
};
const COLS = "id, order_number, restaurant_id, total, currency, refunded_amount, payment_method, payment_status, payment_ref, is_test, email, customer_name, restaurants(slug, name, email)";

async function completeMissedOrder(db: Admin, o: MissedOrder, released: boolean) {
  const r = o.restaurants;
  let refunded = false;
  if (o.payment_method === "online" && o.payment_status === "paid") {
    try {
      const { performRefund } = await import("./refunds.server");
      await performRefund(db, o, { reason: "kitchen_delay", reasonLabel: "Commande non acceptée par le restaurant dans les 5 minutes", key: `refund_${o.id}_missed`, userId: null });
      refunded = true;
    } catch (e) { console.error("missed refund", o.id, e); }
  }
  const money = formatMoney(Number(o.total), currencySchema.parse(o.currency ?? "EUR"));
  const link = `${BASE}/${r.slug}/suivi/${o.id}?access=${encodeURIComponent(issueAccessToken("order", o.id))}`;
  const payLine = o.payment_method !== "online" ? "Aucun paiement n'a été encaissé." : released ? "L'empreinte bancaire est annulée : aucun montant ne sera débité." : refunded ? `Votre paiement de ${money} est remboursé automatiquement (délai bancaire de quelques jours).` : "Le remboursement de votre paiement est en cours de traitement par le restaurant.";
  const tasks: Promise<unknown>[] = [];
  if (o.email) tasks.push(mail(o.email, o.customer_name, r.name, `${r.name} — commande n° ${o.order_number} non acceptée`, `<p>Bonjour,</p><p>Le restaurant <strong>${esc(r.name)}</strong> n'a pas pu accepter votre commande n° ${o.order_number} dans les 5 minutes. Elle est annulée.</p><p>${payLine}</p><p><a href="${link}">Voir ma commande</a></p>`));
  if (r.email) tasks.push(mail(r.email, r.name, "LC Digitale", `Commande n° ${o.order_number} manquée`, `<p>La commande n° ${o.order_number} (${money}) n'a pas été acceptée dans les 5 minutes : elle a été annulée automatiquement et le client a été prévenu.${o.payment_method === "online" ? (released ? " L'empreinte bancaire a été relâchée sans débit." : refunded ? " Le paiement en ligne a été remboursé." : " Attention : le remboursement automatique a échoué, à faire depuis l'espace restaurant.") : ""}</p>`));
  tasks.push(import("./push.server").then(({ notifySubscribers }) => notifySubscribers(db, { order_id: o.id, audience: "customer" }, { title: r.name, body: `Commande n° ${o.order_number} non acceptée à temps : annulée.`, url: `/${r.slug}/suivi/${o.id}` })));
  await Promise.allSettled(tasks);
}

/** Expire toutes les commandes échues. Idempotent, y compris face au déclenchement individuel. */
export async function expireMissedOrders(db: Admin, orderId?: string) {
  let q = db.from("orders").select("id").eq("mode", "delivery").eq("status", "new").is("missed_at", null).not("accept_deadline", "is", null).lte("accept_deadline", new Date().toISOString()).limit(50);
  if (orderId) q = q.eq("id", orderId);
  const { data: due } = await q;
  let count = 0;
  for (const { id } of due ?? []) {
    // Empreinte CB : relâchée immédiatement, aucun débit (releaseOrder passe la commande en annulée).
    let released = false;
    try { const { releaseOrder } = await import("./payments/preauth"); released = await releaseOrder(id); } catch (e) { console.error("missed release", id, e); }
    // La colonne de traitement empêche aussi le rappel déclenché en base de rejouer les alertes.
    const now = new Date().toISOString();
    const claim = db.from("orders").update({ status: "cancelled", missed_at: now, missed_processed_at: now }).eq("id", id).eq("mode", "delivery").is("missed_at", null).is("missed_processed_at", null);
    const { data: rows } = await (released ? claim.eq("status", "cancelled") : claim.eq("status", "new")).select(COLS);
    const o = rows?.[0] as unknown as MissedOrder | undefined; if (!o) continue;
    count++;
    await completeMissedOrder(db, o, released);
  }
  return count;
}

/** Termine le remboursement et les alertes après le changement d’état effectué par l’échéance SQL. */
export async function finalizeExpiredOrder(db: Admin, orderId: string) {
  let released = false;
  try { const { releaseOrder } = await import("./payments/preauth"); released = await releaseOrder(orderId); } catch (e) { console.error("missed release", orderId, e); }
  const { data: rows } = await db.from("orders")
    .update({ missed_processed_at: new Date().toISOString() })
    .eq("id", orderId).eq("mode", "delivery").eq("status", "cancelled")
    .not("missed_at", "is", null).is("missed_processed_at", null).select(COLS);
  const o = rows?.[0] as unknown as MissedOrder | undefined;
  if (!o) return 0;
  await completeMissedOrder(db, o, released);
  return 1;
}
