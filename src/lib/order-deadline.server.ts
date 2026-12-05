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

async function settleMissedPayment(db: Admin, o: MissedOrder): Promise<{ settled: boolean; released: boolean; refunded: boolean }> {
  if (o.payment_status === "authorized") {
    try {
      const { releaseOrder } = await import("./payments/preauth");
      if (await releaseOrder(o.id)) return { settled: true, released: true, refunded: false };
      const { data: current, error } = await db.from("orders").select("payment_status").eq("id", o.id).limit(1);
      if (error) throw error;
      return { settled: current?.[0]?.payment_status === "released", released: current?.[0]?.payment_status === "released", refunded: false };
    } catch (e) {
      console.error("missed release", o.id, e);
      return { settled: false, released: false, refunded: false };
    }
  }
  if (o.payment_method === "online" && ["paid", "partially_refunded"].includes(o.payment_status)) {
    try {
      const { performRefund } = await import("./refunds.server");
      await performRefund(db, o, { reason: "kitchen_delay", reasonLabel: "Commande non acceptée par le restaurant dans les 5 minutes", key: `refund_${o.id}_missed`, userId: null });
      return { settled: true, released: false, refunded: true };
    } catch (e) {
      console.error("missed refund", o.id, e);
      return { settled: false, released: false, refunded: false };
    }
  }
  return { settled: true, released: false, refunded: false };
}

async function completeMissedOrder(db: Admin, o: MissedOrder, released: boolean, refunded: boolean) {
  const r = o.restaurants;
  const money = formatMoney(Number(o.total), currencySchema.parse(o.currency ?? "EUR"));
  const link = `${BASE}/${r.slug}/suivi/${o.id}?access=${encodeURIComponent(issueAccessToken("order", o.id))}`;
  const payLine = o.payment_method !== "online" ? "Aucun paiement n'a été encaissé." : released ? "L'empreinte bancaire est annulée : aucun montant ne sera débité." : refunded ? `Votre paiement de ${money} est remboursé automatiquement (délai bancaire de quelques jours).` : "Le remboursement de votre paiement est en cours de traitement par le restaurant.";
  const tasks: Promise<unknown>[] = [];
  if (o.email) tasks.push(mail(o.email, o.customer_name, r.name, `${r.name} — commande n° ${o.order_number} non acceptée`, `<p>Bonjour,</p><p>Le restaurant <strong>${esc(r.name)}</strong> n'a pas pu accepter votre commande n° ${o.order_number} dans les 5 minutes. Elle est annulée.</p><p>${payLine}</p><p><a href="${link}">Voir ma commande</a></p>`));
  if (r.email) tasks.push(mail(r.email, r.name, "LC Digitale", `Commande n° ${o.order_number} manquée`, `<p>La commande n° ${o.order_number} (${money}) n'a pas été acceptée dans les 5 minutes : elle a été annulée automatiquement et le client a été prévenu.${o.payment_method === "online" ? (released ? " L'empreinte bancaire a été relâchée sans débit." : refunded ? " Le paiement en ligne a été remboursé." : " Attention : le remboursement automatique a échoué, à faire depuis l'espace restaurant.") : ""}</p>`));
  tasks.push(import("./push.server").then(({ notifySubscribers }) => notifySubscribers(db, { order_id: o.id, audience: "customer" }, { title: r.name, body: `Commande n° ${o.order_number} non acceptée à temps : annulée.`, url: `/${r.slug}/suivi/${o.id}` })));
  await Promise.allSettled(tasks);
}

async function claimMissedNotifications(db: Admin, orderId: string): Promise<boolean> {
  const { data, error } = await db.from("orders").update({ missed_processed_at: new Date().toISOString() })
    .eq("id", orderId).eq("mode", "delivery").eq("status", "cancelled")
    .not("missed_at", "is", null).is("missed_processed_at", null).select("id");
  if (error) throw new Error(`Impossible de finaliser la commande manquée ${orderId} : ${error.message}`);
  return !!data?.length;
}

/** Expire toutes les commandes échues. Idempotent, y compris face au déclenchement individuel. */
export async function expireMissedOrders(db: Admin, orderId?: string) {
  let q = db.from("orders").select("id").eq("mode", "delivery").eq("status", "new").is("missed_at", null).not("accept_deadline", "is", null).lte("accept_deadline", new Date().toISOString()).limit(50);
  if (orderId) q = q.eq("id", orderId);
  const { data: due, error } = await q;
  if (error) throw new Error(`Impossible de charger les commandes échues : ${error.message}`);
  let count = 0;
  for (const { id } of due ?? []) {
    const now = new Date().toISOString();
    const { data: rows, error: cancelError } = await db.from("orders").update({ status: "cancelled", missed_at: now })
      .eq("id", id).eq("mode", "delivery").eq("status", "new").is("missed_at", null).is("missed_processed_at", null).select(COLS);
    if (cancelError) throw new Error(`Impossible d'annuler la commande échue ${id} : ${cancelError.message}`);
    const o = rows?.[0] as unknown as MissedOrder | undefined;
    if (!o) continue;
    const payment = await settleMissedPayment(db, o);
    if (!payment.settled || !await claimMissedNotifications(db, id)) continue;
    count++;
    await completeMissedOrder(db, o, payment.released, payment.refunded);
  }
  return count;
}

/** Termine le remboursement et les alertes après le changement d’état effectué par l’échéance SQL. */
export async function finalizeExpiredOrder(db: Admin, orderId: string) {
  const { data: rows, error } = await db.from("orders").select(COLS)
    .eq("id", orderId).eq("mode", "delivery").eq("status", "cancelled")
    .not("missed_at", "is", null).is("missed_processed_at", null).limit(1);
  if (error) throw new Error(`Impossible de relire la commande manquée ${orderId} : ${error.message}`);
  const o = rows?.[0] as unknown as MissedOrder | undefined;
  if (!o) return 0;
  const payment = await settleMissedPayment(db, o);
  if (!payment.settled || !await claimMissedNotifications(db, orderId)) return 0;
  await completeMissedOrder(db, o, payment.released, payment.refunded);
  return 1;
}
