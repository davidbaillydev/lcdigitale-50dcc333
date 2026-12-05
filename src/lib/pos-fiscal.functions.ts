import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sha256 } from "./pos-integrity";
import { checkPosSnapshot, type PosSnapshot } from "./pos-fiscal.server";

type Snapshot = PosSnapshot;
const input = z.object({ restaurantId: z.string().uuid() });
const check = checkPosSnapshot;
export const getPosFiscalOverview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => input.parse(d))
  .handler(async ({ data, context }) => {
    const { data: agency, error: roleError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (roleError || !agency) throw new Error("Réservé à l’agence.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: raw, error } = await supabaseAdmin.rpc("pos_integrity_snapshot", { _restaurant: data.restaurantId });
    if (error || !raw) throw new Error("Journal fiscal indisponible.");
    const snapshot = raw as unknown as Snapshot;
    if (!snapshot.restaurant) throw new Error("Restaurant introuvable.");
    const valid = await check(snapshot);
    if (!valid) {
      const { error: auditError } = await supabaseAdmin.rpc("pos_append_jet", { _restaurant: data.restaurantId, _type: "integrity_error", _actor: context.userId, _details: { operation: "verification", capturedAt: snapshot.capturedAt } });
      if (auditError) throw new Error("Anomalie d’intégrité ; journalisation indisponible.");
    }
    const { data: archives, error: archivesError } = await context.supabase.from("pos_fiscal_archives").select("id, created_at, hash").eq("restaurant_id", data.restaurantId).order("created_at", { ascending: false }).limit(20);
    if (archivesError) throw new Error("Historique des archives indisponible.");
    return { restaurant: snapshot.restaurant, head: snapshot.head, valid, receiptCount: snapshot.receipts.length, legacyCount: snapshot.legacyReceipts.length, eventCount: snapshot.jet.length,
      jet: snapshot.jet.slice(-100).reverse().map(({ id, event_type, actor_id, created_at, hash }) => ({ id, event_type, actor_id, created_at, hash })), archives: archives ?? [] };
  });
export const createPosFiscalArchive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => input.parse(d))
  .handler(async ({ data, context }) => {
    const { data: agency, error: roleError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (roleError || !agency) throw new Error("Réservé à l’agence.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { createSignedArchive } = await import("./pos-archive.server");
    const a = await createSignedArchive(supabaseAdmin, data.restaurantId, context.userId);
    return { id: a.id, createdAt: a.createdAt, content: a.content, hash: a.hash, filename: `archive-caisse-${a.slug}-${a.id}.json` };
  });
export const downloadPosFiscalArchive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => input.extend({ archiveId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: agency, error: roleError } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (roleError || !agency) throw new Error("Réservé à l’agence.");
    const { data: row, error } = await context.supabase.from("pos_fiscal_archives").select("id, content_text, hash").eq("id", data.archiveId).eq("restaurant_id", data.restaurantId).single();
    if (error || !row || await sha256(row.content_text) !== row.hash) throw new Error("Archive absente ou empreinte incorrecte.");
    return { content: row.content_text, hash: row.hash, filename: `archive-caisse-${row.id}.json` };
  });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function assertAgency(context: { supabase: any; userId: string }) {
  const { data: agency, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (error || !agency) throw new Error("Réservé à l’agence.");
}
export const getPosVaultStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => input.parse(d))
  .handler(async ({ data, context }) => {
    await assertAgency(context);
    const { vaultConfig } = await import("./pos-vault.server");
    const cfg = vaultConfig();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [{ count: total }, { data: copies }] = await Promise.all([
      supabaseAdmin.from("pos_fiscal_archives").select("id", { count: "exact", head: true }).eq("restaurant_id", data.restaurantId),
      supabaseAdmin.from("pos_vault_copies").select("archive_id, synced_at, retain_until").eq("restaurant_id", data.restaurantId).order("synced_at", { ascending: false }).limit(1000),
    ]);
    return { configured: !!cfg, bucket: cfg?.bucket ?? null, region: cfg?.region ?? null, total: total ?? 0, vaulted: copies?.length ?? 0, lastSync: copies?.[0]?.synced_at ?? null };
  });
export const syncPosVaultNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => input.parse(d))
  .handler(async ({ context }) => {
    await assertAgency(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { syncVault } = await import("./pos-vault.server");
    const r = await syncVault(supabaseAdmin);
    if (!r.configured) throw new Error("Coffre-fort non configuré.");
    return { copied: r.copied, failed: r.failures.length };
  });
/** Auditor dossier: static HTML with 7-day signed links straight to the vault — the auditor never touches the database. */
export const createPosAuditorDossier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth]).inputValidator((d: unknown) => input.parse(d))
  .handler(async ({ data, context }) => {
    await assertAgency(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { presign } = await import("./pos-vault.server");
    const { buildAuditorDossier } = await import("./pos-vault-dossier");
    const { data: r } = await supabaseAdmin.from("restaurants").select("name, slug").eq("id", data.restaurantId).single();
    const { data: copies, error } = await supabaseAdmin.from("pos_vault_copies").select("archive_id, object_key, seal_key, hash, retain_until, synced_at, pos_fiscal_archives(kind, period_key, created_at)").eq("restaurant_id", data.restaurantId).order("synced_at");
    if (error || !copies?.length) throw new Error("Aucune archive dans le coffre pour ce restaurant.");
    const expires = new Date(Date.now() + 7 * 864e5);
    const rows = await Promise.all(copies.map(async (c) => {
      const a = c.pos_fiscal_archives as unknown as { kind: string; period_key: string | null; created_at: string } | null;
      return { id: c.archive_id, kind: a?.kind ?? "", period: a?.period_key ?? null, createdAt: a?.created_at ?? c.synced_at, hash: c.hash, retainUntil: c.retain_until, archiveUrl: await presign(c.object_key), sealUrl: await presign(c.seal_key) };
    }));
    await supabaseAdmin.rpc("pos_append_jet", { _restaurant: data.restaurantId, _type: "auditor_dossier", _actor: context.userId, _details: { archives: rows.length, expiresAt: expires.toISOString() } });
    return { html: buildAuditorDossier(r?.name ?? "Restaurant", rows, expires), filename: `dossier-auditeur-${r?.slug ?? "caisse"}.html` };
  });
