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