import { featuresOf } from "./features";
// Réservations avec empreinte bancaire Stripe (SetupIntent) : aucun débit à la réservation,
// débit off-session du montant no-show uniquement sur action de l'équipe.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { stripeCall, stripeForRestaurant } from "@/lib/payments.functions";
import { RESERVATION_DISPLAY_COLUMNS, reservationDisplay, reservationStatusInput, type ReservationDisplayRow } from "./reservation-security";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

export type ReservationSettings = { enabled: boolean; noShowFee: number; maxParty: number };

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return supabaseAdmin as any;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const settingsOf = (config: any): ReservationSettings => ({
  enabled: !!config?.reservations?.enabled,
  noShowFee: Math.max(0, Number(config?.reservations?.noShowFee ?? 0)),
  maxParty: Math.min(30, Math.max(1, Number(config?.reservations?.maxParty ?? 10))),
});

async function managerReservation(context: { supabase: SupabaseClient<Database>; userId: string }, id: string) {
  if (!context.userId) throw new Error("Accès refusé");
  const { data: res, error } = await context.supabase.from("reservations")
    .select("id, restaurant_id, status, no_show_fee").eq("id", id).maybeSingle();
  if (error || !res) throw new Error("Réservation introuvable");
  const { data: access, error: accessError } = await context.supabase.rpc("can_access_restaurant", { _user_id: context.userId, _restaurant_id: res.restaurant_id });
  const { data: manager, error: managerError } = await context.supabase.rpc("is_restaurant_manager", { _user_id: context.userId, _restaurant_id: res.restaurant_id });
  if (accessError || access !== true) throw new Error("Accès refusé");
  if (managerError || manager !== true) throw new Error("Réservé au gérant");
  return res;
}

/** Read under caller RLS; only display data and a card-presence flag cross the RPC boundary. */
export const listReservations = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ restaurantId: z.string().uuid() }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const since = new Date(Date.now() - 2 * 86_400_000).toISOString();
    const { data: rows, error } = await context.supabase.from("reservations")
      .select(RESERVATION_DISPLAY_COLUMNS).eq("restaurant_id", data.restaurantId)
      .gte("starts_at", since).neq("status", "pending_card").order("starts_at").limit(200);
    if (error) throw new Error("Impossible de lire les réservations");
    if (!rows?.length) return [];
    const safeRows = rows as unknown as ReservationDisplayRow[];
    const db = await admin();
    const { data: cards, error: cardError } = await db.from("reservations").select("id, payment_method")
      .eq("restaurant_id", data.restaurantId).in("id", safeRows.map((row) => row.id)).limit(200);
    if (cardError) throw new Error("Impossible de lire les réservations");
    const cardIds = new Set<string>((cards ?? []).filter((row: { payment_method: string | null }) => !!row.payment_method).map((row: { id: string }) => row.id));
    return safeRows.map((row) => reservationDisplay(row, cardIds.has(row.id)));
  });

/** Managers/agency only. The atomic RPC rechecks actor, scope, current status and payment attempts. */
export const updateReservationStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => reservationStatusInput.parse(d))
  .handler(async ({ data, context }) => {
    await managerReservation(context, data.id);
    const db = await admin();
    const { error } = await db.rpc("change_reservation_status", { _reservation_id: data.id, _actor_id: context.userId, _status: data.status });
    if (error) throw new Error("Modification refusée : réservation déjà modifiée ou prélèvement engagé.");
    return { status: data.status };
  });

/** Infos publiques pour le formulaire de réservation. */
export const reservationInfo = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().max(40) }).parse(d))
  .handler(async ({ data }) => {
    const db = await admin();
    const { data: r } = await db.from("restaurants").select("id, config, enabled_features").eq("slug", data.slug).eq("active", true).maybeSingle();
    if (!r) return null;
    if (!featuresOf(r.enabled_features).reservation) return { ...settingsOf(r.config), enabled: false, featureOff: true, cardRequired: false, publishableKey: null };
    const s = settingsOf(r.config);
    const stripe = s.noShowFee > 0 ? await stripeForRestaurant(r.id) : null;
    return { ...s, cardRequired: s.noShowFee > 0 && !!stripe, publishableKey: stripe?.publishable ?? null };
  });

export const createReservation = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    slug: z.string().max(40),
    customer_name: z.string().trim().min(2).max(80),
    phone: z.string().trim().min(8).max(20),
    email: z.string().trim().email().max(255).or(z.literal("")),
    party_size: z.number().int().min(1).max(30),
    starts_at: z.string().datetime(),
    notes: z.string().max(500).optional(),
  }).parse(d))
  .handler(async ({ data }) => {
    const db = await admin();
    const { data: r } = await db.from("restaurants").select("id, name, config, enabled_features").eq("slug", data.slug).eq("active", true).maybeSingle();
    if (!r) throw new Error("Restaurant introuvable");
    if (!featuresOf(r.enabled_features).reservation) throw new Error("Ce restaurant ne prend pas de réservations en ligne.");
    const s = settingsOf(r.config);
    if (!s.enabled) throw new Error("Ce restaurant ne prend pas de réservations en ligne.");
    if (!Number.isFinite(s.noShowFee) || s.noShowFee > 200) throw new Error("Garantie de réservation invalide.");
    if (s.noShowFee > 0 && (r.config?.currency ?? "EUR") !== "EUR") throw new Error("La garantie Stripe des réservations est disponible en euros uniquement.");
    if (data.party_size > s.maxParty) throw new Error(`Au-delà de ${s.maxParty} personnes, appelez le restaurant.`);
    const when = new Date(data.starts_at);
    if (when.getTime() < Date.now() + 30 * 60_000) throw new Error("Choisissez un horaire au moins 30 minutes à l'avance.");
    if (when.getTime() > Date.now() + 90 * 86_400_000) throw new Error("Réservation possible jusqu'à 90 jours à l'avance.");
    const stripe = s.noShowFee > 0 ? await stripeForRestaurant(r.id) : null;
    const { data: row, error } = await db.from("reservations").insert({
      restaurant_id: r.id, customer_name: data.customer_name, phone: data.phone, email: data.email || null,
      party_size: data.party_size, starts_at: when.toISOString(), notes: data.notes || null,
      status: stripe ? "pending_card" : "confirmed", no_show_fee: stripe ? s.noShowFee : 0,
    }).select("id").single();
    if (error) throw new Error("Réservation impossible");
    const { grantAccess } = await import("./customer-access.server");
    grantAccess("reservation", row.id);
    if (!stripe) return { id: row.id as string, clientSecret: null as string | null };
    const cus = await stripeCall("/customers", stripe.secret, {
      name: data.customer_name, phone: data.phone, ...(data.email ? { email: data.email } : {}),
      "metadata[reservation_id]": row.id,
    }) as { id: string };
    const si = await stripeCall("/setup_intents", stripe.secret, {
      customer: cus.id, usage: "off_session", "automatic_payment_methods[enabled]": "true",
      "metadata[reservation_id]": row.id, "metadata[restaurant_id]": r.id,
      description: `Garantie réservation ${r.name}`,
    }) as { id: string; client_secret: string };
    const { error: cardError } = await db.from("reservations").update({ stripe_customer: cus.id, setup_intent: si.id }).eq("id", row.id).eq("status", "pending_card");
    if (cardError) throw new Error("Impossible d'enregistrer la garantie bancaire.");
    return { id: row.id as string, clientSecret: si.client_secret };
  });

/** Vérifie l'empreinte auprès de Stripe après le retour du formulaire. */
export const confirmReservation = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { requireCustomerAccess } = await import("./customer-access.server");
    requireCustomerAccess("reservation", data.id);
    const db = await admin();
    const { data: res } = await db.from("reservations").select("id, restaurant_id, status, setup_intent, starts_at, party_size, customer_name, no_show_fee").eq("id", data.id).maybeSingle();
    if (!res) throw new Error("Réservation introuvable");
    if (res.status === "pending_card" && res.setup_intent) {
      const stripe = await stripeForRestaurant(res.restaurant_id);
      if (stripe) {
        const si = await stripeCall(`/setup_intents/${encodeURIComponent(res.setup_intent)}`, stripe.secret) as { status: string; payment_method?: string; metadata?: { reservation_id?: string } };
        if (si.metadata?.reservation_id === res.id && si.status === "succeeded" && si.payment_method) {
          const { data: confirmed, error } = await db.from("reservations").update({ status: "confirmed", payment_method: si.payment_method })
            .eq("id", res.id).eq("status", "pending_card").select("status").maybeSingle();
          if (error) throw new Error("Confirmation impossible");
          if (confirmed) res.status = confirmed.status;
          else {
            const { data: current, error: readError } = await db.from("reservations").select("status").eq("id", res.id).single();
            if (readError || !current) throw new Error("Confirmation impossible");
            res.status = current.status;
          }
        }
      }
    }
    return { status: res.status as string, starts_at: res.starts_at as string, party_size: res.party_size as number, customer_name: res.customer_name as string, no_show_fee: Number(res.no_show_fee) };
  });

/** Débite le montant no-show sur la carte enregistrée (équipe du restaurant). */
export const chargeNoShow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).strict().parse(d))
  .handler(async ({ data, context }) => {
    const res = await managerReservation(context, data.id);
    const db = await admin();
    const stripe = await stripeForRestaurant(res.restaurant_id);
    const { runNoShowCharge, stripeCredentialFingerprint } = await import("./reservation-charge.server");
    return runNoShowCharge({
      fingerprint: stripe ? await stripeCredentialFingerprint(stripe.secret) : "",
      claim: async (fingerprint) => {
        const { data: claim, error } = await db.rpc("claim_reservation_charge", {
          _reservation_id: res.id, _actor_id: context.userId, _provider_fingerprint: fingerprint,
        });
        if (error || !claim) throw new Error("Prélèvement refusé : garantie indisponible, réservation modifiée ou sécurité non installée.");
        return claim;
      },
      finish: async (attempt, state, intent) => {
        const { error } = await db.rpc("finish_reservation_charge", {
          _attempt_id: attempt.id, _actor_id: context.userId, _state: state, _payment_intent: intent,
        });
        if (error) throw new Error("Résultat bancaire non enregistré ; rapprochement nécessaire, ne pas relancer un débit.");
      },
      stripe: (path, form, key) => {
        if (!stripe) throw new Error("Stripe n'est plus actif pour ce restaurant.");
        return stripeCall(path, stripe.secret, form, key ? { idempotencyKey: key, timeoutMs: 20_000 } : { timeoutMs: 20_000 });
      },
    });
  });

/** Réglages réservation (gérant ou agence). */
export const saveReservationSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    restaurantId: z.string().uuid(), enabled: z.boolean(), noShowFee: z.number().min(0).max(200), maxParty: z.number().int().min(1).max(30),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok, error: roleError } = await context.supabase.rpc("is_restaurant_manager", { _user_id: context.userId, _restaurant_id: data.restaurantId });
    if (roleError || ok !== true) throw new Error("Réservé au gérant");
    const db = await admin();
    const { data: r } = await db.from("restaurants").select("config").eq("id", data.restaurantId).single();
    const config = { ...(r?.config ?? {}), reservations: { enabled: data.enabled, noShowFee: data.noShowFee, maxParty: data.maxParty } };
    const { error } = await db.from("restaurants").update({ config }).eq("id", data.restaurantId);
    if (error) throw new Error("Enregistrement impossible");
    return settingsOf(config);
  });
