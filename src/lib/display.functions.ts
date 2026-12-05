import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { featuresOf } from "./features";
import { toDisplayBoard, type DisplayOrder } from "./display-board";
import type { SupabaseClient } from "@supabase/supabase-js";

async function sha256(v: string) {
  const { createHash } = await import("crypto");
  return createHash("sha256").update(v).digest("hex");
}

async function requireManagerWithDisplay(supabase: SupabaseClient, userId: string, restaurantId: string) {
  const { data: ok } = await supabase.rpc("is_restaurant_manager", { _user_id: userId, _restaurant_id: restaurantId });
  if (!ok) throw new Error("Accès refusé");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: r } = await supabaseAdmin.from("restaurants").select("enabled_features").eq("id", restaurantId).single();
  if (!featuresOf(r?.enabled_features).display) throw new Error("Module LC Display non inclus dans votre abonnement");
  return supabaseAdmin;
}

const rid = z.object({ restaurantId: z.string().uuid() });

export const listDisplayScreens = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rid.parse(d))
  .handler(async ({ data, context }) => {
    const db = await requireManagerWithDisplay(context.supabase, context.userId, data.restaurantId);
    const { data: rows, error } = await db.from("display_screens").select("id,name,theme,promo_text,revoked_at,created_at")
      .eq("restaurant_id", data.restaurantId).is("revoked_at", null).order("created_at", { ascending: false });
    if (error) throw new Error("Impossible de charger les écrans");
    return rows ?? [];
  });

export const createDisplayScreen = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rid.extend({
    name: z.string().trim().min(1).max(60),
    theme: z.enum(["dark", "light"]),
    promoText: z.string().trim().max(140),
  }).parse(d))
  .handler(async ({ data, context }) => {
    const db = await requireManagerWithDisplay(context.supabase, context.userId, data.restaurantId);
    const { randomBytes } = await import("crypto");
    const token = randomBytes(24).toString("base64url");
    const { error } = await db.from("display_screens").insert({ restaurant_id: data.restaurantId, name: data.name, theme: data.theme, promo_text: data.promoText, token_hash: await sha256(token) });
    if (error) throw new Error("Impossible de créer l'écran");
    return { token };
  });

export const revokeDisplayScreen = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rid.extend({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const db = await requireManagerWithDisplay(context.supabase, context.userId, data.restaurantId);
    const { error } = await db.from("display_screens").update({ revoked_at: new Date().toISOString() }).eq("id", data.id).eq("restaurant_id", data.restaurantId);
    if (error) throw new Error("Impossible de révoquer l'écran");
    return { ok: true };
  });

export type DisplayBoard =
  | { available: false }
  | { available: true; name: string; logo: string | null; brand: { primary?: string; accent?: string } | null; theme: string; promo: string; orders: DisplayOrder[] };

/** Public : vérifie jeton + module + restaurant actif, renvoie un DTO minimal. */
export const getDisplayBoard = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().min(1).max(60), token: z.string().min(10).max(100) }).parse(d))
  .handler(async ({ data }): Promise<DisplayBoard> => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: r, error: restaurantError } = await db.from("restaurants").select("id,name,logo_url,brand,enabled_features").eq("slug", data.slug).eq("active", true).maybeSingle();
    if (restaurantError) throw new Error(`Impossible de charger le restaurant : ${restaurantError.message}`);
    if (!r || !featuresOf(r.enabled_features).display) return { available: false };
    const { data: screen, error: screenError } = await db.from("display_screens").select("theme,promo_text").eq("restaurant_id", r.id)
      .eq("token_hash", await sha256(data.token)).is("revoked_at", null).maybeSingle();
    if (screenError) throw new Error(`Impossible de vérifier l'écran : ${screenError.message}`);
    if (!screen) return { available: false };
    const since = new Date(Date.now() - 12 * 3600_000).toISOString();
    const { data: rows, error: ordersError } = await db.from("orders").select("order_number,status,mode,is_test")
      .eq("restaurant_id", r.id).in("status", ["accepted", "ready"]).gte("created_at", since).limit(200);
    if (ordersError) throw new Error(`Impossible de charger les commandes : ${ordersError.message}`);
    return { available: true, name: r.name, logo: r.logo_url, brand: (r.brand ?? null) as { primary?: string; accent?: string } | null, theme: screen.theme, promo: screen.promo_text, orders: toDisplayBoard(rows ?? []) };
  });
