import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { APP_KEYS, appKeySchema, enabledAppsOf, releaseSchema } from "./apps-catalog";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

const BUCKET = "app-releases";

async function assertAgency(supabase: SupabaseClient<Database>, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error || !data) throw new Error("Réservé à l'agence");
}

/** Console agence : versions déposées et apps activées par restaurant. */
export const listAppReleases = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  await assertAgency(context.supabase, context.userId);
  const [{ data: releases, error }, { data: restaurants, error: rErr }] = await Promise.all([
    context.supabase.from("app_releases").select("id, app_key, version, notes, size_bytes, published, created_at").order("created_at", { ascending: false }),
    context.supabase.from("restaurants").select("id, name, slug, enabled_features").order("name"),
  ]);
  if (error || rErr) throw new Error("Chargement impossible");
  return {
    releases: (releases ?? []).map((r) => ({ id: r.id, appKey: r.app_key, version: r.version, notes: r.notes, sizeBytes: Number(r.size_bytes), published: r.published, createdAt: r.created_at })),
    restaurants: (restaurants ?? []).map((r) => ({ id: r.id, name: r.name, slug: r.slug, apps: enabledAppsOf(r.enabled_features) })),
  };
});

export const createAppUploadUrl = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ appKey: appKeySchema }).parse(v))
  .handler(async ({ data, context }) => {
    await assertAgency(context.supabase, context.userId);
    const path = `${data.appKey}/${crypto.randomUUID()}.apk`;
    const { data: signed, error } = await context.supabase.storage.from(BUCKET).createSignedUploadUrl(path);
    if (error || !signed) throw new Error("Dépôt impossible");
    return { path, token: signed.token };
  });

export const saveAppRelease = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => releaseSchema.parse(v))
  .handler(async ({ data, context }) => {
    await assertAgency(context.supabase, context.userId);
    if (!data.storagePath.startsWith(`${data.appKey}/`)) throw new Error("Fichier invalide");
    const { error } = await context.supabase.from("app_releases").insert({ app_key: data.appKey, version: data.version, notes: data.notes, storage_path: data.storagePath, size_bytes: data.sizeBytes, created_by: context.userId });
    if (error) throw new Error("Enregistrement impossible");
    return { ok: true };
  });

export const deleteAppRelease = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ id: z.string().uuid() }).parse(v))
  .handler(async ({ data, context }) => {
    await assertAgency(context.supabase, context.userId);
    const { data: row } = await context.supabase.from("app_releases").select("storage_path").eq("id", data.id).maybeSingle();
    if (!row) throw new Error("Version introuvable");
    await context.supabase.storage.from(BUCKET).remove([row.storage_path]);
    const { error } = await context.supabase.from("app_releases").delete().eq("id", data.id);
    if (error) throw new Error("Suppression impossible");
    return { ok: true };
  });

/** Active ou retire une app pour un restaurant, sans toucher aux autres modules. */
export const setRestaurantApp = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ restaurantId: z.string().uuid(), appKey: appKeySchema, enabled: z.boolean() }).parse(v))
  .handler(async ({ data, context }) => {
    await assertAgency(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: r, error } = await supabaseAdmin.from("restaurants").select("enabled_features").eq("id", data.restaurantId).single();
    if (error || !r) throw new Error("Restaurant introuvable");
    const current = enabledAppsOf(r.enabled_features);
    const next = APP_KEYS.filter((k) => (k === data.appKey ? data.enabled : current.includes(k)));
    const base = r.enabled_features && typeof r.enabled_features === "object" && !Array.isArray(r.enabled_features) ? r.enabled_features : {};
    const { error: uErr } = await supabaseAdmin.from("restaurants").update({ enabled_features: { ...base, apps: next } }).eq("id", data.restaurantId);
    if (uErr) throw new Error("Enregistrement impossible");
    return { apps: next };
  });

/** Espace restaurant : apps activées avec la dernière version et un lien de téléchargement d'une heure. */
export const getRestaurantApps = createServerFn({ method: "GET" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ slug: z.string().min(1).max(120) }).parse(v))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: r } = await supabaseAdmin.from("restaurants").select("id, enabled_features").eq("slug", data.slug).maybeSingle();
    if (!r) throw new Error("Restaurant introuvable");
    const { data: allowed } = await context.supabase.rpc("can_access_restaurant", { _user_id: context.userId, _restaurant_id: r.id });
    if (!allowed) throw new Error("Accès refusé");
    const keys = enabledAppsOf(r.enabled_features);
    if (!keys.length) return { apps: [] };
    const { data: rows } = await supabaseAdmin.from("app_releases").select("app_key, version, notes, size_bytes, storage_path, created_at").in("app_key", keys).eq("published", true).order("created_at", { ascending: false });
    const apps = await Promise.all(keys.map(async (key) => {
      const latest = (rows ?? []).find((x) => x.app_key === key);
      if (!latest) return { appKey: key, release: null };
      const { data: s } = await supabaseAdmin.storage.from("app-releases").createSignedUrl(latest.storage_path, 3600, { download: `${key === "caisse" ? "lc-caisse" : `lc-${key}`}-${latest.version}.apk` });
      return { appKey: key, release: { version: latest.version, notes: latest.notes, sizeBytes: Number(latest.size_bytes), publishedAt: latest.created_at, url: s?.signedUrl ?? null } };
    }));
    return { apps };
  });
