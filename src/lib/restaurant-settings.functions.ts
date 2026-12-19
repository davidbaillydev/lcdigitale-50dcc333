import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { RESTAURANT_COLUMNS, type Restaurant } from "./shop";
import { notificationSettingsSchema } from "./order-notification-roles";
import { orderSoundSchema } from "./order-sound";

import { countrySchema, currencySchema } from "./money";

const minutes = z.number().int().min(0).max(1440);
export const settingsSchema = z.object({
  opening: z.record(z.enum(["0", "1", "2", "3", "4", "5", "6"]), z.array(z.tuple([minutes, minutes])).max(4)),
  delivery: z.object({
    minOrder: z.number().min(0).max(500000),
    fee: z.number().min(0).max(100000),
    freeFrom: z.number().min(0).max(1000000),
    zones: z.array(z.object({ cp: z.string().trim().regex(/^\d{5}$/), city: z.string().trim().min(1).max(80) })).max(100),
  }),
  config: z.object({
    country: countrySchema.optional(), currency: currencySchema.optional(),
    slotMinutes: z.number().int().min(5).max(120),
    lead: z.object({ pickup: z.number().int().min(0).max(240), delivery: z.number().int().min(0).max(240) }),
    hoursLabel: z.string().max(120).optional(),
    tagline: z.string().max(200).optional(),
    autoAccept: z.boolean(),
    ordersPaused: z.boolean().optional(),
    orderSound: orderSoundSchema.optional(),
    timing: z.object({ asap: z.boolean(), scheduled: z.boolean(), scheduledWhileClosed: z.boolean().optional(), prepMode: z.enum(["auto", "manual"]), defaultPrep: z.number().int().min(5).max(180) }),
    modes: z.object({ pickup: z.boolean(), delivery: z.boolean(), dine_in: z.boolean() }),
    pickupMinOrder: z.number().min(0).max(500000).nullable(),
    payments: z.object({ online: z.boolean().optional(), onlineDeliveryOnly: z.boolean().optional(), preauth: z.boolean().optional(), on_site: z.boolean(), counter: z.boolean(), card_terminal: z.boolean(), qr: z.boolean().optional() }),
    kiosk: z.object({ cardOnly: z.boolean() }).optional(),
    pos: z.object({ enabled: z.boolean() }).optional(),
    serviceFee: z.object({
      enabled: z.boolean(), kind: z.enum(["fixed", "percent"]), value: z.number().min(0).max(100),
      modes: z.object({ delivery: z.boolean(), pickup: z.boolean(), dine_in: z.boolean(), kiosk: z.boolean() }),
    }).optional(),
    printing: z.object({
      width: z.union([z.literal(58), z.literal(80)]), auto: z.boolean(),
      autoKitchen: z.boolean().optional(), autoReceipt: z.boolean().optional(),
      trigger: z.enum(["arrival", "acceptance"]).default("arrival"),
      textSize: z.enum(["compact", "normal", "large", "xlarge"]).default("normal"),
      font: z.enum(["sans", "mono", "condensed"]).default("sans"),
      kitchen: z.object({ allergens: z.boolean().default(true), options: z.boolean(), notes: z.boolean(), customer: z.boolean(), contact: z.boolean(), prices: z.boolean(), paid: z.boolean().default(true), qc: z.boolean().default(false) }),
    }),
  }),
});
export type Settings = z.infer<typeof settingsSchema>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function assertManager(supabase: any, userId: string, restaurantId: string) {
  const { data } = await supabase.rpc("is_restaurant_manager", { _user_id: userId, _restaurant_id: restaurantId });
  if (!data) throw new Error("Réservé au gérant ou à l'agence");
}

/** Fiche complète d'un restaurant pour son gérant ou l'agence (y compris hors ligne). */
export const loadRestaurantAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ slug: z.string().max(40) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin.from("restaurants").select(`${RESTAURANT_COLUMNS}, active`).eq("slug", data.slug).maybeSingle();
    if (!row) throw new Error("Restaurant introuvable");
    await assertManager(context.supabase, context.userId, (row as { id: string }).id);
    return row as unknown as Restaurant & { active: boolean };
  });

export const saveRestaurantSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ restaurantId: z.string().uuid(), settings: settingsSchema }).parse(d))
  .handler(async ({ data, context }) => {
    await assertManager(context.supabase, context.userId, data.restaurantId);
    const s = data.settings;
    if ((s.config.currency ?? "EUR") === "EUR" && (s.delivery.minOrder > 500 || s.delivery.fee > 100 || s.delivery.freeFrom > 1000 || (s.config.pickupMinOrder ?? 0) > 500)) throw new Error("Montant supérieur au plafond EUR.");
    if (!s.config.timing.asap && !s.config.timing.scheduled) throw new Error("Proposez au moins « Dès que possible » ou « Planifiée »");
    if (!s.config.modes.pickup && !s.config.modes.delivery && !s.config.modes.dine_in) throw new Error("Activez au moins un mode de commande");
    for (const ranges of Object.values(s.opening)) for (const [a, b] of ranges) if (a >= b) throw new Error("Une plage horaire a une fin avant son début");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: cur } = await supabaseAdmin.from("restaurants").select("config, delivery").eq("id", data.restaurantId).single();
    const marketing = (cur?.config as { marketing?: unknown } | null)?.marketing;
    const qr = (cur?.config as { qr?: unknown } | null)?.qr;
    const reservations = (cur?.config as { reservations?: unknown } | null)?.reservations;
    const customDomains = (cur?.config as { customDomains?: unknown } | null)?.customDomains;
    const { geoZones, origin, capacity } = (cur?.delivery as { geoZones?: unknown; origin?: unknown; capacity?: unknown } | null) ?? {};
    // L'impression est un réglage agence : un gérant ne peut pas la modifier.
    const { data: isAgency } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    const printing = (cur?.config as { printing?: unknown } | null)?.printing;
    if (!isAgency && printing) s.config.printing = printing as typeof s.config.printing;
    // Voie B (borne 100 % CB) : choix fiscal réservé à l'agence.
    if (!isAgency) { const k = (cur?.config as { kiosk?: { cardOnly?: boolean } } | null)?.kiosk; if (k) s.config.kiosk = { cardOnly: k.cardOnly === true }; else delete s.config.kiosk; }
    // Frais de service : réglage agence uniquement, conservé tel quel pour un gérant.
    if (!isAgency) { const sf = (cur?.config as { serviceFee?: unknown } | null)?.serviceFee; if (sf) s.config.serviceFee = sf as typeof s.config.serviceFee; else delete s.config.serviceFee; }
    // Caisse comptoir intégrée : activation agence uniquement (désactivée par défaut, Hiboutik reste la caisse).
    if (!isAgency) { const p = (cur?.config as { pos?: { enabled?: boolean } } | null)?.pos; if (p) s.config.pos = { enabled: p.enabled === true }; else delete s.config.pos; }
    if (s.config.payments.online === false) s.config.modes.delivery = false;
    if (s.config.kiosk?.cardOnly) { s.config.payments.counter = false; s.config.payments.card_terminal = true; }
    const { error } = await supabaseAdmin.from("restaurants").update({ opening: s.opening, delivery: { ...s.delivery, ...(geoZones ? { geoZones } : {}), ...(origin ? { origin } : {}), ...(capacity ? { capacity } : {}) } as never, config: { ...s.config, currency: s.config.currency ?? (cur?.config as { currency?: string } | null)?.currency ?? "EUR", country: s.config.country ?? (cur?.config as { country?: string } | null)?.country ?? "FR", ...((cur?.config as { paymentModules?: unknown } | null)?.paymentModules ? { paymentModules: (cur?.config as { paymentModules?: unknown }).paymentModules } : {}), ordersPaused: (cur?.config as { ordersPaused?: boolean } | null)?.ordersPaused === true, ...(marketing ? { marketing } : {}), ...(qr ? { qr } : {}), ...(reservations ? { reservations } : {}), ...(customDomains ? { customDomains } : {}), ...((cur?.config as { platformFee?: unknown } | null)?.platformFee ? { platformFee: (cur?.config as { platformFee?: unknown }).platformFee } : {}), ...((cur?.config as { notifications?: unknown } | null)?.notifications ? { notifications: (cur?.config as { notifications?: unknown }).notifications } : {}), ...((cur?.config as { upsell?: unknown } | null)?.upsell ? { upsell: (cur?.config as { upsell?: unknown }).upsell } : {}) } as never }).eq("id", data.restaurantId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Menu QR par table et lien d'avis Google (gérant ou agence). */
export const saveQrSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    restaurantId: z.string().uuid(),
    tables: z.number().int().min(0).max(300).optional(),
    embed: z.object({
      label: z.string().trim().min(1).max(30),
      color: z.string().regex(/^#[0-9a-f]{6}$/i),
      position: z.enum(["right", "left"]),
      mode: z.enum(["floating", "inline"]),
      domains: z.array(z.string().trim().max(200).regex(/^https:\/\/[a-z0-9.-]+(:\d+)?\/?$/i)).max(20),
    }).optional(),
    room: z.boolean().optional(),
    self: z.boolean().optional(),
    tableValidation: z.boolean().optional(),
    reviewUrl: z.string().trim().max(300).regex(/^https:\/\/[^\s]+$/).optional().or(z.literal("")),
  }).parse(d))
  .handler(async ({ data, context }) => {
    await assertManager(context.supabase, context.userId, data.restaurantId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: cur } = await supabaseAdmin.from("restaurants").select("config").eq("id", data.restaurantId).single();
    const prev = (cur?.config as Record<string, unknown>) ?? {};
    const config = data.tables === undefined
      ? { ...prev, ...(data.embed ? { embed: data.embed } : {}) }
      : { ...prev, ...(data.embed ? { embed: data.embed } : {}), qr: { tables: data.tables, room: !!data.room, self: !!data.self, tableValidation: !!data.tableValidation, ...(data.reviewUrl ? { reviewUrl: data.reviewUrl } : {}) } };
    const { error } = await supabaseAdmin.from("restaurants").update({ config: config as never }).eq("id", data.restaurantId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Bascule instantanée de la prise de commandes (équipe du restaurant ou agence). */
export const toggleOrdersPaused = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ restaurantId: z.string().uuid(), paused: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("can_access_restaurant", { _user_id: context.userId, _restaurant_id: data.restaurantId });
    if (!ok) throw new Error("Accès refusé");
    const { data: config, error } = await context.supabase.rpc("set_orders_paused", { _restaurant_id: data.restaurantId, _paused: data.paused });
    if (error) throw new Error(error.message);
    return { paused: data.paused, resumeAt: (config as { ordersResumeAt?: string } | null)?.ordersResumeAt ?? null };
  });

/** Historique privé, limité aux membres de cet établissement. */
export const getOrdersAvailabilityHistory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ restaurantId: z.string().uuid(), before: z.string().datetime().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("can_access_restaurant", { _user_id: context.userId, _restaurant_id: data.restaurantId });
    if (!ok) throw new Error("Accès refusé");
    let query = context.supabase.from("restaurant_order_availability_audit").select("id, action, actor_email, occurred_at, resume_at").eq("restaurant_id", data.restaurantId).order("occurred_at", { ascending: false }).limit(50);
    if (data.before) query = query.lt("occurred_at", data.before);
    const { data: rows, error } = await query;
    if (error) throw new Error(error.message);
    return rows ?? [];
  });

/** Interrupteurs des emails automatiques (gérant ou agence). */
export const saveNotifications = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    restaurantId: z.string().uuid(),
    notifications: notificationSettingsSchema,
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!ok) throw new Error("Réservé à l'agence");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: cur, error: e1 } = await supabaseAdmin.from("restaurants").select("config").eq("id", data.restaurantId).single();
    if (e1 || !cur) throw new Error("Restaurant introuvable");
    const config = { ...((cur.config as Record<string, unknown>) ?? {}), notifications: data.notifications };
    const { error } = await supabaseAdmin.from("restaurants").update({ config: config as never }).eq("id", data.restaurantId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Domaines personnalisés du restaurant (agence uniquement). */
export const saveCustomDomains = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    restaurantId: z.string().uuid(),
    domains: z.array(z.string().trim().toLowerCase().max(200).regex(/^(?!-)[a-z0-9-]{1,63}(?<!-)(\.[a-z0-9-]{1,63})+$/)).max(10),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAgency } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAgency) throw new Error("Réservé à l'agence");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: cur, error: e1 } = await supabaseAdmin.from("restaurants").select("config").eq("id", data.restaurantId).single();
    if (e1 || !cur) throw new Error("Restaurant introuvable");
    const domains = [...new Set(data.domains)];
    const config = { ...((cur.config as Record<string, unknown>) ?? {}), customDomains: domains };
    const { error } = await supabaseAdmin.from("restaurants").update({ config: config as never }).eq("id", data.restaurantId);
    if (error) throw new Error(error.message);
    return { ok: true, domains };
  });

/** Ventes suggestives : mode automatique ou sélection manuelle (gérant ou agence). */
export const saveUpsell = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    restaurantId: z.string().uuid(),
    upsell: z.object({ mode: z.enum(["auto", "manual"]), itemIds: z.array(z.string().min(1).max(100)).max(12), categoryIds: z.array(z.string().min(1).max(100)).max(12), prompt: z.boolean().optional() }),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("is_restaurant_manager", { _user_id: context.userId, _restaurant_id: data.restaurantId });
    if (!ok) throw new Error("Accès refusé");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: cur, error: e1 } = await supabaseAdmin.from("restaurants").select("config").eq("id", data.restaurantId).single();
    if (e1 || !cur) throw new Error("Restaurant introuvable");
    const config = { ...((cur.config as Record<string, unknown>) ?? {}), upsell: data.upsell };
    const { error } = await supabaseAdmin.from("restaurants").update({ config: config as never }).eq("id", data.restaurantId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Modules de paiement proposés au restaurant (agence uniquement). */
export const savePaymentModules = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    restaurantId: z.string().uuid(),
    modules: z.object({
      stripe: z.boolean(), mollie: z.boolean(), paypal: z.boolean(), lyra: z.boolean(), sumup: z.boolean(), mobileMoney: z.boolean().optional(), cinetpay: z.boolean().optional(), payliv: z.boolean().optional(),
    }),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: isAgency } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!isAgency) throw new Error("Réservé à l'agence");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: cur, error: e1 } = await supabaseAdmin.from("restaurants").select("config").eq("id", data.restaurantId).single();
    if (e1 || !cur) throw new Error("Restaurant introuvable");
    const config = { ...((cur.config as Record<string, unknown>) ?? {}), paymentModules: data.modules };
    const { error } = await supabaseAdmin.from("restaurants").update({ config: config as never }).eq("id", data.restaurantId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
