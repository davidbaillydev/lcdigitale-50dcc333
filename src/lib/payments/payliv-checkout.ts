// PayLiv : encaissement Mobile Money intégré au site (création, relecture du statut avec la clé du restaurant, code OTP, notification facultative).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { currencyOf, type Currency } from "../money";
import { countryOf } from "../country";
import { admin, getRow, markPaid } from "./shared";
import { PAYLIV_API, paylivKeyFor } from "./payliv-config";
import { normalizePaylivPhone, paylivCountry, paylivCreateError, paylivOutcome, paylivStatusOrderId, paylivStep, paylivWebhookTrust, type PaylivStep } from "./payliv-pay";

export type PaylivCfg = { key: string; mode: "test" | "live"; secret: string | null };

/** Compte PayLiv utilisable : activé et clé secrète du mode choisi enregistrée. Le secret de notification est facultatif. */
export async function paylivForRestaurant(restaurantId: string, requireEnabled = true): Promise<PaylivCfg | null> {
  const row = await getRow(restaurantId, "payliv");
  if (!row || (requireEnabled && !row.enabled)) return null;
  const { mode, key } = paylivKeyFor(row.credentials);
  return key ? { key, mode, secret: row.credentials["webhookSecret"] || null } : null;
}

/** Mobile Money proposé sur le site : pays couvert, devise du pays et compte PayLiv prêt. */
export async function paylivAvailable(r: { id: string; config?: unknown }): Promise<boolean> {
  if (!paylivCountry(countryOf(r), currencyOf(r as { config?: { currency?: string } | null }))) return false;
  return !!(await paylivForRestaurant(r.id));
}

async function paylivFetch(key: string, path: string, json?: unknown): Promise<{ status: number; body: unknown }> {
  const res = await fetch(`${PAYLIV_API}${path}`, {
    method: json === undefined ? "GET" : "POST",
    headers: { "X-API-Key": key, ...(json === undefined ? {} : { "Content-Type": "application/json" }) },
    body: json === undefined ? null : JSON.stringify(json),
    signal: AbortSignal.timeout(json === undefined ? 15000 : 35000),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const cancelUnpaid = async (orderId: string, status: "failed" | "expired" = "failed") => {
  const db = await admin();
  await db.from("orders").update({ payment_status: status, status: "cancelled", updated_at: new Date().toISOString() }).eq("id", orderId).eq("payment_status", "pending").eq("status", "awaiting_payment");
};

/** Contrôle avant l'enregistrement de la commande : numéro et opérateur du pays du restaurant. */
export function paylivCustomer(r: { config?: unknown }, input: { phone: string; operator: string } | undefined) {
  const country = countryOf(r);
  const c = paylivCountry(country, currencyOf(r as { config?: { currency?: string } | null }));
  if (!c) throw new Error("Le paiement Mobile Money n'est pas proposé dans ce pays.");
  const operator = c.operators.find((o) => o.id === input?.operator);
  if (!operator) throw new Error("Choisissez votre opérateur Mobile Money.");
  const phone = normalizePaylivPhone(c, input?.phone ?? "");
  if (!phone) throw new Error(`Numéro Mobile Money invalide : saisissez un numéro du pays (+${c.prefix}).`);
  return { country, phone, operator: operator.id };
}

/** Envoie la demande de paiement au téléphone du client pour une commande déjà enregistrée (appelé par createOrder). */
export async function startPaylivPayment(
  o: { id: string; order_number: number; total: number; restaurant_id: string; currency: Currency },
  restaurantName: string, customer: { country: string; phone: string; operator: string }, origin: string,
): Promise<PaylivStep> {
  const cfg = await paylivForRestaurant(o.restaurant_id);
  if (!cfg) { await cancelUnpaid(o.id); throw new Error("Le paiement Mobile Money n'est pas disponible pour ce restaurant."); }
  const publicHook = !/localhost|127\.0\.0\.1/.test(origin);
  let res: { status: number; body: unknown };
  try {
    res = await paylivFetch(cfg.key, "/api-payments-mobile-money", {
      amount: Number(o.total), currency: o.currency, phone: customer.phone, country: customer.country, provider: customer.operator,
      title: `${restaurantName} — commande n° ${o.order_number}`.slice(0, 120),
      // Frais PayLiv à la charge du restaurant : le client paie exactement le total de sa commande.
      fee_bearer: "merchant",
      ...(publicHook ? { webhook_url: `${origin}/api/public/payliv-webhook` } : {}),
      metadata: { order_id: o.id },
    });
  } catch {
    // Issue inconnue : la commande reste en attente, une notification PayLiv pourra encore la rattacher.
    throw new Error(paylivCreateError(0, null).message);
  }
  const created = res.status < 300 ? paylivStep(res.body) : null;
  if (!created) {
    const code = (res.body as { code?: unknown } | null)?.code;
    console.error("PayLiv création", res.status, typeof code === "string" ? code : "");
    const err = paylivCreateError(res.status < 300 ? 502 : res.status, code);
    if (err.definite) await cancelUnpaid(o.id);
    throw new Error(err.message);
  }
  const db = await admin();
  await db.from("orders").update({ payment_ref: `payliv:${created.paymentId}` }).eq("id", o.id);
  return created.step;
}

/** Relit le statut réel du paiement chez PayLiv avec la clé du restaurant et met la commande à jour (idempotent). */
export async function handlePaylivPayment(paymentId: string): Promise<"paid" | "failed" | "pending"> {
  const db = await admin();
  const { data: o } = await db.from("orders").select("id, restaurant_id, status, total, currency, payment_method, payment_status, payment_ref").eq("payment_ref", `payliv:${paymentId}`).maybeSingle();
  if (!o || o.payment_method !== "online") return "pending";
  if (o.payment_status !== "pending") return o.payment_status === "paid" ? "paid" : "failed";
  const cfg = await paylivForRestaurant(o.restaurant_id, false);
  if (!cfg) return "pending";
  const res = await paylivFetch(cfg.key, `/api-payments-status?payment_id=${encodeURIComponent(paymentId)}`);
  if (res.status !== 200) return "pending";
  const outcome = paylivOutcome(res.body, { paymentId, total: Number(o.total), currency: String(o.currency ?? "EUR") });
  if (outcome === "paid") {
    // Une seule transition : deux confirmations simultanées ne déclenchent pas deux envois en cuisine.
    const { data: claimed } = await db.from("orders").update({ payment_status: "paid", updated_at: new Date().toISOString() }).eq("id", o.id).eq("payment_status", "pending").select("id");
    if ((claimed ?? []).length) await markPaid(o);
    return "paid";
  }
  if (outcome === "mismatch") { console.error("PayLiv : montant ou devise différent de la commande", o.id); return "pending"; }
  if (outcome === "failed") { await cancelUnpaid(o.id); return "failed"; }
  return "pending";
}

/** Signature PayLiv : HMAC-SHA256 hexadécimal du corps brut avec le secret de confirmation du restaurant. */
export async function paylivSignatureValid(raw: string, signature: string, secret: string): Promise<boolean> {
  const { createHmac, timingSafeEqual } = await import("crypto");
  const expected = Buffer.from(createHmac("sha256", secret).update(raw).digest("hex"));
  const received = Buffer.from(signature.trim().toLowerCase().replace(/^sha256=/, ""));
  return expected.length === received.length && timingSafeEqual(expected, received);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * Notification reçue de PayLiv. Elle ne prouve jamais un paiement : avec un secret enregistré la signature est exigée,
 * sans secret elle sert seulement de signal, et dans les deux cas le statut est relu chez PayLiv avec la clé du restaurant.
 */
export async function handlePaylivWebhook(raw: string, signature: string): Promise<number> {
  let body: { payment_id?: unknown; data?: { id?: unknown }; metadata?: { order_id?: unknown } } | null = null;
  try { body = JSON.parse(raw); } catch { return 400; }
  const paymentId = String(body?.payment_id ?? body?.data?.id ?? "");
  if (!UUID.test(paymentId)) return 200; // événement sans paiement (retrait…) : ignoré
  const db = await admin();
  let { data: o } = await db.from("orders").select("id, restaurant_id").eq("payment_ref", `payliv:${paymentId}`).maybeSingle();
  let attach = false;
  if (!o) {
    // Création restée sans réponse : la commande en attente est retrouvée par sa référence, jamais une commande déjà rattachée.
    const orderId = String(body?.metadata?.order_id ?? "");
    if (!UUID.test(orderId)) return 200;
    ({ data: o } = await db.from("orders").select("id, restaurant_id").eq("id", orderId).is("payment_ref", null).eq("payment_method", "online").eq("payment_status", "pending").eq("status", "awaiting_payment").maybeSingle());
    if (!o) return 200;
    attach = true;
  }
  const cfg = await paylivForRestaurant(o.restaurant_id, false);
  if (!cfg) return 200;
  const trust = paylivWebhookTrust(cfg.secret, cfg.secret ? await paylivSignatureValid(raw, signature, cfg.secret) : false);
  if (trust === "refused") return 401;
  if (attach) {
    if (trust === "ping") {
      // Sans signature, le rattachement n'est accepté que si PayLiv déclare lui-même cette commande pour ce paiement.
      const res = await paylivFetch(cfg.key, `/api-payments-status?payment_id=${encodeURIComponent(paymentId)}`);
      if (res.status !== 200 || paylivStatusOrderId(res.body, paymentId) !== o.id) return 200;
    }
    await db.from("orders").update({ payment_ref: `payliv:${paymentId}` }).eq("id", o.id).is("payment_ref", null);
  }
  await handlePaylivPayment(paymentId);
  return 200;
}

/** Filet de sécurité sans notification : relit chez PayLiv les paiements encore en attente (client reparti avant la confirmation). */
export async function sweepPaylivPending(limit = 20): Promise<number> {
  const db = await admin();
  const now = Date.now();
  const { data } = await db.from("orders").select("payment_ref").like("payment_ref", "payliv:%").eq("payment_method", "online").eq("payment_status", "pending").eq("status", "awaiting_payment")
    .gte("created_at", new Date(now - 6 * 3600_000).toISOString()).lte("created_at", new Date(now - 60_000).toISOString()).order("created_at", { ascending: true }).limit(limit);
  let settled = 0;
  for (const row of data ?? []) {
    const outcome = await handlePaylivPayment(String(row.payment_ref).slice(7)).catch(() => "pending" as const);
    if (outcome !== "pending") settled++;
  }
  return settled;
}

/** Transmet à PayLiv le code reçu par le client (opérateurs à validation par code). */
export const submitPaylivOtp = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid(), access: z.string().max(1000).optional(), otp: z.string().trim().regex(/^\d{4,8}$/, "Code à 4 à 8 chiffres.") }).parse(d))
  .handler(async ({ data }) => {
    const { requireCustomerAccess } = await import("../customer-access.server");
    requireCustomerAccess("order", data.orderId, data.access);
    const db = await admin();
    const { data: o } = await db.from("orders").select("id, restaurant_id, payment_status, status, payment_ref").eq("id", data.orderId).maybeSingle();
    const ref = String(o?.payment_ref ?? "");
    if (!o || !ref.startsWith("payliv:") || o.payment_status !== "pending" || o.status !== "awaiting_payment") return { ok: false, message: "Ce paiement n'attend plus de code." };
    const cfg = await paylivForRestaurant(o.restaurant_id, false);
    if (!cfg) return { ok: false, message: "Paiement Mobile Money indisponible." };
    try {
      const res = await paylivFetch(cfg.key, "/api-payments-submit-otp", { payment_id: ref.slice(7), otp: data.otp });
      if (res.status >= 400 && res.status < 500) return { ok: false, message: "Code refusé. Vérifiez-le et réessayez." };
      return { ok: true, message: "Code envoyé. Confirmation en cours…" };
    } catch {
      return { ok: true, message: "Code transmis, réponse de l'opérateur en attente…" };
    }
  });
