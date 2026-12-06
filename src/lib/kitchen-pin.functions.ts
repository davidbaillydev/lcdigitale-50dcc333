import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function hashPin(pin: string, salt: string) {
  const { pbkdf2Sync } = await import("crypto");
  return pbkdf2Sync(pin, salt, 100_000, 32, "sha256").toString("hex");
}

const rid = z.object({ restaurantId: z.string().uuid() });

/** Indique si un code PIN cuisine est configuré (membres du restaurant). */
export const hasKitchenPin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rid.parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("can_access_restaurant", { _user_id: context.userId, _restaurant_id: data.restaurantId });
    if (!ok) throw new Error("Accès refusé");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin.from("restaurant_kitchen_pins").select("restaurant_id").eq("restaurant_id", data.restaurantId).maybeSingle();
    if (error) throw new Error("Impossible de vérifier l'accès cuisine");
    const { data: manager, error: roleError } = await context.supabase.rpc("is_restaurant_manager", { _user_id: context.userId, _restaurant_id: data.restaurantId });
    if (roleError) throw new Error("Vérification des droits impossible");
    return { enabled: !!row, required: manager !== true };
  });

/** Gérant/agence : définit (ou supprime avec pin=null) le code PIN cuisine. */
export const setKitchenPin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rid.extend({ pin: z.string().regex(/^\d{4,6}$/, "Le code doit contenir 4 à 6 chiffres").nullable() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!ok) throw new Error("Réservé à l'agence");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.pin === null) {
      await supabaseAdmin.from("restaurant_kitchen_pins").delete().eq("restaurant_id", data.restaurantId);
      return { enabled: false };
    }
    const { randomBytes } = await import("crypto");
    const salt = randomBytes(16).toString("hex");
    const { error } = await supabaseAdmin.from("restaurant_kitchen_pins").upsert({
      restaurant_id: data.restaurantId, salt, pin_hash: await hashPin(data.pin, salt), failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return { enabled: true };
  });

/** Vérifie le code PIN (5 essais, puis blocage 5 minutes). */
export const verifyKitchenPin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rid.extend({ pin: z.string().regex(/^\d{4,6}$/) }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("can_access_restaurant", { _user_id: context.userId, _restaurant_id: data.restaurantId });
    if (!ok) throw new Error("Accès refusé");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error: readError } = await supabaseAdmin.from("restaurant_kitchen_pins").select("*").eq("restaurant_id", data.restaurantId).maybeSingle();
    if (readError) throw new Error("Vérification du code impossible");
    if (!row) throw new Error("Aucun code cuisine configuré : contactez l’agence.");
    if (row.locked_until && new Date(row.locked_until) > new Date()) throw new Error("Trop d'essais : réessayez dans quelques minutes");
    const { timingSafeEqual } = await import("crypto");
    const good = timingSafeEqual(Buffer.from(await hashPin(data.pin, row.salt), "hex"), Buffer.from(row.pin_hash, "hex"));
    if (good) {
      const { data: sessionId, error: sessionError } = await context.supabase.rpc("kitchen_auth_session_id");
      if (sessionError || !sessionId) throw new Error("Reconnectez-vous pour déverrouiller la cuisine.");
      const { error: grantError } = await supabaseAdmin.from("kitchen_access_sessions").upsert({
        user_id: context.userId, session_id: sessionId, restaurant_id: data.restaurantId,
        pin_hash: row.pin_hash, expires_at: new Date(Date.now() + 5 * 60_000).toISOString(),
      });
      if (grantError) throw new Error("Déverrouillage impossible");
      await supabaseAdmin.from("restaurant_kitchen_pins").update({ failed_attempts: 0, locked_until: null }).eq("restaurant_id", data.restaurantId);
      return { ok: true };
    }
    const fails = row.failed_attempts + 1;
    await supabaseAdmin.from("restaurant_kitchen_pins").update({
      failed_attempts: fails >= 5 ? 0 : fails,
      locked_until: fails >= 5 ? new Date(Date.now() + 5 * 60_000).toISOString() : null,
    }).eq("restaurant_id", data.restaurantId);
    return { ok: false };
  });

export const revokeKitchenAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rid.parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("revoke_kitchen_access", { _restaurant: data.restaurantId });
    if (error) throw new Error("Verrouillage serveur impossible");
    return { ok: true };
  });

export const renewKitchenAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rid.parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok, error } = await context.supabase.rpc("renew_kitchen_access", { _restaurant: data.restaurantId });
    if (error) throw new Error("Vérification de l’accès impossible");
    return { ok: ok === true };
  });

/** Agence : indique si un code PIN dédié aux bornes est défini. */
export const hasKioskPin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rid.parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!ok) throw new Error("Réservé à l'agence");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin.from("restaurant_kiosk_pins").select("restaurant_id").eq("restaurant_id", data.restaurantId).maybeSingle();
    const { data: kitchen } = await supabaseAdmin.from("restaurant_kitchen_pins").select("restaurant_id").eq("restaurant_id", data.restaurantId).maybeSingle();
    return { enabled: !!row, kitchenFallback: !row && !!kitchen };
  });

/** Agence : définit ou réinitialise (pin=null) le code PIN des bornes. */
export const setKioskPin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rid.extend({ pin: z.string().regex(/^\d{4,6}$/, "Le code doit contenir 4 à 6 chiffres").nullable() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: ok } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (!ok) throw new Error("Réservé à l'agence");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    if (data.pin === null) {
      await supabaseAdmin.from("restaurant_kiosk_pins").delete().eq("restaurant_id", data.restaurantId);
      return { enabled: false };
    }
    const { randomBytes } = await import("crypto");
    const salt = randomBytes(16).toString("hex");
    const { error } = await supabaseAdmin.from("restaurant_kiosk_pins").upsert({
      restaurant_id: data.restaurantId, salt, pin_hash: await hashPin(data.pin, salt), failed_attempts: 0, locked_until: null, updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
    return { enabled: true };
  });

/**
 * Borne (public, sans compte) : déverrouille le sélecteur de borne avec le code PIN des bornes,
 * ou à défaut le code PIN cuisine. Sans aucun code, le sélecteur reste verrouillé. 5 essais puis 5 minutes.
 */
export const verifyKioskSwitchPin = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => rid.extend({ pin: z.string().regex(/^\d{4,6}$/) }).parse(d))
  .handler(async ({ data }) => {
    const { kioskAttemptKey } = await import("./customer-access.server");
    const callerKey = kioskAttemptKey(data.restaurantId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: allowed, error } = await supabaseAdmin.rpc("claim_kiosk_pin_attempt", { _caller_key: callerKey });
    if (error || allowed !== true) return { ok: false, reason: "locked" as const };
    const kiosk = await supabaseAdmin.from("restaurant_kiosk_pins").select("pin_hash, salt").eq("restaurant_id", data.restaurantId).maybeSingle();
    const row = kiosk.data ?? (await supabaseAdmin.from("restaurant_kitchen_pins").select("pin_hash, salt").eq("restaurant_id", data.restaurantId).maybeSingle()).data;
    if (!row) return { ok: false, reason: "no_pin" as const };
    const { timingSafeEqual } = await import("crypto");
    const good = timingSafeEqual(Buffer.from(await hashPin(data.pin, row.salt), "hex"), Buffer.from(row.pin_hash, "hex"));
    return { ok: good, reason: good ? null : "wrong" as const };
  });
