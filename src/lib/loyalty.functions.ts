import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { featuresOf } from "./features";
import { assertLoyaltyAdjustAllowed, loyaltySettings, phoneKey, pointsValue } from "./loyalty";

const token = z.string().regex(/^[A-Za-z0-9_-]{20,64}$/);

/** Client : crée (ou retrouve) sa carte depuis sa commande, avec consentement explicite. */
export const enrollLoyalty = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid(), access: z.string().max(1000).optional(), consent: z.literal(true) }).parse(d))
  .handler(async ({ data }) => {
    const { requireCustomerAccess } = await import("./customer-access.server");
    requireCustomerAccess("order", data.orderId, data.access);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { issueCard } = await import("./loyalty.server");
    const { data: o } = await db.from("orders").select("id,restaurant_id,phone,first_name,customer_name,email,is_test,loyalty_account_id,restaurants(slug,enabled_features)").eq("id", data.orderId).maybeSingle();
    const rest = o?.restaurants as unknown as { slug: string; enabled_features: unknown } | null;
    if (!o || !rest || !featuresOf(rest.enabled_features).loyalty) throw new Error("Programme de fidélité indisponible");
    if (o.is_test) throw new Error("Commande de test : pas de carte fidélité");
    const key = phoneKey(o.phone ?? "");
    if (key.length !== 9) throw new Error("Numéro de téléphone requis pour la carte fidélité");
    // Crée uniquement un NOUVEAU compte : saisir le numéro d'un autre client ne donne jamais accès à sa cagnotte.
    const { data: acc, error } = await db.from("loyalty_accounts")
      .insert({ restaurant_id: o.restaurant_id, phone_key: key, name: o.first_name ?? o.customer_name, ...(o.email ? { email: o.email } : {}), consent_at: new Date().toISOString() })
      .select("id").single();
    if (error?.code === "23505") throw new Error("Une carte existe déjà pour ce numéro : utilisez « Retrouver ma carte » pour la recevoir par e-mail.");
    if (error || !acc) throw new Error("Impossible de créer la carte");
    const t = await issueCard(db, acc.id);
    if (!o.loyalty_account_id) await db.from("orders").update({ loyalty_account_id: acc.id }).eq("id", o.id).is("loyalty_account_id", null);
    return { token: t, slug: rest.slug };
  });

/** Public : carte du client (jeton secret), sans téléphone ni e-mail. */
export const getLoyaltyCard = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().min(1).max(60), token }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { accountByToken } = await import("./loyalty.server");
    const { data: r } = await db.from("restaurants").select("id,name,logo_url,brand,config,enabled_features").eq("slug", data.slug).eq("active", true).maybeSingle();
    if (!r || !featuresOf(r.enabled_features).loyalty) return null;
    const acc = await accountByToken(db, r.id, data.token);
    if (!acc) return null;
    const s = loyaltySettings((r.config as { loyalty?: object } | null)?.loyalty);
    const { data: history } = await db.from("loyalty_ledger").select("kind,points,created_at").eq("account_id", acc.id).order("created_at", { ascending: false }).limit(10);
    return { restaurant: { name: r.name, logo: r.logo_url, brand: r.brand as { primary?: string; accent?: string } | null }, name: acc.name, points: acc.balance, value: pointsValue(acc.balance, s), settings: s, history: history ?? [] };
  });

/**
 * Client sur un autre appareil : saisit son téléphone, reçoit par e-mail un lien vers une nouvelle carte.
 * Réponse identique que le compte existe ou non ; un envoi au plus toutes les 2 minutes par compte.
 */
export const requestLoyaltyLink = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().min(1).max(60), phone: z.string().trim().regex(/^[0-9 +().-]{8,20}$/) }).parse(d))
  .handler(async ({ data }) => {
    const done = { ok: true as const };
    const key = phoneKey(data.phone);
    if (key.length !== 9) return done;
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: r } = await db.from("restaurants").select("id,slug,name,email,brand,logo_url,enabled_features").eq("slug", data.slug).eq("active", true).maybeSingle();
    if (!r || !featuresOf(r.enabled_features).loyalty) return done;
    const cutoff = new Date(Date.now() - 120_000).toISOString();
    const { data: acc } = await db.from("loyalty_accounts").update({ link_sent_at: new Date().toISOString() })
      .eq("restaurant_id", r.id).eq("phone_key", key).not("email", "is", null).or(`link_sent_at.is.null,link_sent_at.lt.${cutoff}`)
      .select("id,name,email").maybeSingle();
    if (!acc?.email) return done;
    const { issueCard } = await import("./loyalty.server");
    const { brevo, brevoReady } = await import("./order-email.server");
    const { loyaltyLinkHtml } = await import("./email-templates");
    if (!brevoReady()) return done;
    const { getRequestHeader } = await import("@tanstack/react-start/server");
    const { trustedOrigin } = await import("./trusted-origin");
    let base = "https://restaurant.lcdigitale.fr";
    try { base = trustedOrigin(getRequestHeader("origin")); } catch { /* repli */ }
    const t = await issueCard(db, acc.id);
    await brevo({ sender: { email: "contact@lcdigitale.fr", name: r.name }, ...(r.email ? { replyTo: { email: r.email, name: r.name } } : {}), to: [{ email: acc.email }], subject: `${r.name} — votre carte fidélité`, htmlContent: loyaltyLinkHtml(acc.name, r as never, `${base}/${r.slug}/fidelite/${t}`) }, "loyalty-link");
    return done;
  });

async function requireManager(supabase: any, userId: string, restaurantId: string) {
  const { data: ok } = await supabase.rpc("is_restaurant_manager", { _user_id: userId, _restaurant_id: restaurantId });
  if (!ok) throw new Error("Accès refusé");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: r } = await supabaseAdmin.from("restaurants").select("enabled_features").eq("id", restaurantId).single();
  if (!featuresOf(r?.enabled_features).loyalty) throw new Error("Module LC Loyalty non inclus dans votre abonnement");
  return supabaseAdmin;
}

export const adjustLoyalty = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ restaurantId: z.string().uuid(), accountId: z.string().uuid(), points: z.number().int().min(-100000).max(100000).refine((n) => n !== 0), note: z.string().trim().min(3).max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    const db = await requireManager(context.supabase, context.userId, data.restaurantId);
    if (data.points > 0) {
      // Créditer des points revient à offrir de l'argent : réservé à l'agence (un gérant peut seulement retirer).
      const { data: agency } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
      assertLoyaltyAdjustAllowed(data.points, !!agency);
    }
    const { data: acc } = await db.from("loyalty_accounts").select("id").eq("id", data.accountId).eq("restaurant_id", data.restaurantId).maybeSingle();
    if (!acc) throw new Error("Compte introuvable");
    const { error } = await db.rpc("loyalty_apply", { _account: acc.id, _order: null as unknown as string, _kind: "adjust", _points: data.points, _ref: crypto.randomUUID(), _note: data.note, _actor: context.userId });
    if (error) throw new Error("Ajustement impossible");
    return { ok: true };
  });

/** RGPD : suppression du compte fidélité et de son historique. */
export const deleteLoyaltyAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ restaurantId: z.string().uuid(), accountId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = await requireManager(context.supabase, context.userId, data.restaurantId);
    await db.from("orders").update({ loyalty_account_id: null }).eq("loyalty_account_id", data.accountId).eq("restaurant_id", data.restaurantId);
    const { error } = await db.from("loyalty_accounts").delete().eq("id", data.accountId).eq("restaurant_id", data.restaurantId);
    if (error) throw new Error("Suppression impossible");
    return { ok: true };
  });

/** Agence uniquement : règles du programme. */
export const saveLoyaltySettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({
    restaurantId: z.string().uuid(),
    settings: z.object({ pointsPerEuro: z.number().min(0.1).max(100), euroPer100: z.number().min(0.1).max(100), minPoints: z.number().int().min(0).max(100000), expiryMonths: z.number().int().min(1).max(60), stackWithPromo: z.boolean(), cardOnly: z.boolean().default(false), label: z.string().trim().max(40).default("") }).strict(),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: admin } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!admin) throw new Error("Réservé à l'agence");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: r } = await db.from("restaurants").select("config").eq("id", data.restaurantId).single();
    const config = { ...((r?.config as Record<string, unknown>) ?? {}), loyalty: { ...data.settings, cardOnly: true } };
    const { error } = await db.from("restaurants").update({ config: config as never }).eq("id", data.restaurantId);
    if (error) throw new Error("Enregistrement impossible");
    return { ok: true };
  });

/**
 * Borne / caisse : inscription sur place d'un client sans carte (consentement explicite).
 * Crée uniquement un NOUVEAU compte : un numéro déjà inscrit ne reçoit jamais de carte ici
 * (sinon n'importe qui pourrait s'approprier la cagnotte d'un autre en tapant son numéro).
 */
export const enrollLoyaltyOnSite = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({
    slug: z.string().min(1).max(60),
    phone: z.string().trim().regex(/^[0-9 +().-]{8,20}$/),
    name: z.string().trim().max(60).optional(),
    email: z.string().trim().email().max(120).optional(),
    consent: z.literal(true),
  }).parse(d))
  .handler(async ({ data }) => {
    const key = phoneKey(data.phone);
    if (key.length !== 9) return { status: "invalid" as const };
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: r } = await db.from("restaurants").select("id,enabled_features").eq("slug", data.slug).eq("active", true).maybeSingle();
    if (!r || !featuresOf(r.enabled_features).loyalty) throw new Error("Programme de fidélité indisponible");
    const { data: acc, error } = await db.from("loyalty_accounts")
      .insert({ restaurant_id: r.id, phone_key: key, name: data.name || null, ...(data.email ? { email: data.email.toLowerCase() } : {}), consent_at: new Date().toISOString() })
      .select("id").single();
    if (error?.code === "23505") return { status: "exists" as const };
    if (error || !acc) throw new Error("Impossible de créer la carte");
    const { issueCard } = await import("./loyalty.server");
    return { status: "created" as const, token: await issueCard(db, acc.id) };
  });
