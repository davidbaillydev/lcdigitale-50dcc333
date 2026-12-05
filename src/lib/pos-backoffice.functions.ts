import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertPosAccess } from "./pos-access";
import { POS_PRINT_EVENTS, posGrandTotals, isLogEvent } from "./pos-backoffice";

const rid = z.object({ restaurantId: z.string().uuid() });
const PAGE = 50;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function managerAdmin(supabase: any, userId: string, restaurantId: string) {
  await assertPosAccess(supabase, userId, restaurantId, true);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

/** Sales of a Paris date range (inclusive dates YYYY-MM-DD), paginated, cancelled sales kept visible. */
export const getPosBackofficeSales = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rid.extend({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), page: z.number().int().min(0).max(10000) }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = await managerAdmin(context.supabase, context.userId, data.restaurantId);
    const start = new Date(`${data.from}T00:00:00+01:00`); start.setHours(start.getHours() - 1);
    const end = new Date(`${data.to}T23:59:59+01:00`); end.setHours(end.getHours() + 1);
    const { data: rows, error, count } = await admin.from("orders")
      .select("id, pos_receipt_number, created_at, total, discount, status, pos_payments, pos_tender, pos_fiscal_hash, items", { count: "exact" })
      .eq("restaurant_id", data.restaurantId).eq("source", "pos").gte("created_at", start.toISOString()).lte("created_at", end.toISOString())
      .order("pos_receipt_number", { ascending: false }).range(data.page * PAGE, data.page * PAGE + PAGE - 1);
    if (error) throw new Error("Ventes indisponibles.");
    const parisDay = (iso: string) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));
    const sales = (rows ?? []).filter((r) => { const k = parisDay(r.created_at); return k >= data.from && k <= data.to; })
      .map((r) => ({ id: r.id, number: r.pos_receipt_number, at: r.created_at, total: Number(r.total), discount: Number(r.discount ?? 0), cancelled: r.status === "cancelled",
        payments: (r.pos_payments as { method: string; amount: number }[] | null) ?? [], hash: r.pos_fiscal_hash, lines: Array.isArray(r.items) ? r.items.length : 0 }));
    return { sales, count: count ?? 0, pageSize: PAGE };
  });

/** Hash-chained JET (all events) or technical log (non-sale events), newest first. */
export const getPosBackofficeJet = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rid.extend({ kind: z.enum(["jet", "logs", "prints"]), page: z.number().int().min(0).max(10000) }).parse(d))
  .handler(async ({ data, context }) => {
    const admin = await managerAdmin(context.supabase, context.userId, data.restaurantId);
    let q = admin.from("pos_jet").select("id, sequence, event_type, actor_id, created_at, hash, previous_hash, payload_text", { count: "exact" }).eq("restaurant_id", data.restaurantId);
    if (data.kind === "logs") q = q.not("event_type", "in", "(sale,discount)");
    if (data.kind === "prints") q = q.in("event_type", [...POS_PRINT_EVENTS]);
    const { data: rows, error, count } = await q.order("sequence", { ascending: false }).range(data.page * PAGE, data.page * PAGE + PAGE - 1);
    if (error) throw new Error("Journal indisponible.");
    const actors = [...new Set((rows ?? []).map((r) => r.actor_id).filter((x): x is string => !!x))];
    const emails: Record<string, string> = {};
    if (actors.length) {
      await Promise.all(actors.map(async (id) => { const { data: u } = await admin.auth.admin.getUserById(id); if (u?.user?.email) emails[id] = u.user.email; }));
    }
    return { events: (rows ?? []).filter((r) => data.kind !== "logs" || isLogEvent(r.event_type)).map((r) => {
      const details: Record<string, string | number | boolean | null> = {};
      try {
        const raw = (JSON.parse(r.payload_text) as { details?: Record<string, unknown> }).details ?? {};
        for (const [k, v] of Object.entries(raw)) if (v === null || ["string", "number", "boolean"].includes(typeof v)) details[k] = v as string | number | boolean | null;
      } catch { /* signed text stays untouched; details are display-only */ }
      return { id: r.id, sequence: r.sequence, type: r.event_type, at: r.created_at, actor: r.actor_id ? emails[r.actor_id] ?? "Compte supprimé ou système" : "Système", hash: r.hash, previousHash: r.previous_hash, details };
    }), count: count ?? 0, pageSize: PAGE };
  });

/** Perpetual grand total since installation plus current Paris day/month/year. */
export const getPosGrandTotals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rid.parse(d))
  .handler(async ({ data, context }) => {
    const admin = await managerAdmin(context.supabase, context.userId, data.restaurantId);
    const rows: { created_at: string; total: number; status: string }[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data: page, error } = await admin.from("orders").select("created_at, total, status").eq("restaurant_id", data.restaurantId).eq("source", "pos").order("created_at").order("id").range(offset, offset + 999);
      if (error) throw new Error("Grands totaux indisponibles.");
      rows.push(...((page ?? []) as typeof rows));
      if ((page?.length ?? 0) < 1000) break;
    }
    const { data: head } = await admin.from("pos_integrity_heads").select("starts_at, receipt_number").eq("restaurant_id", data.restaurantId).maybeSingle();
    return { ...posGrandTotals(rows), lastReceipt: head?.receipt_number ?? 0, since: head?.starts_at ?? null };
  });

/** Integrity status for managers (agency keeps archive creation). Anomalies are written to the JET. */
export const getPosIntegrityStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rid.parse(d))
  .handler(async ({ data, context }) => {
    const admin = await managerAdmin(context.supabase, context.userId, data.restaurantId);
    const { checkPosSnapshot } = await import("./pos-fiscal.server");
    const { data: raw, error } = await admin.rpc("pos_integrity_snapshot", { _restaurant: data.restaurantId });
    if (error || !raw) throw new Error("Vérification indisponible.");
    const snap = raw as unknown as import("./pos-fiscal.server").PosSnapshot;
    const valid = await checkPosSnapshot(snap);
    if (!valid) await admin.rpc("pos_append_jet", { _restaurant: data.restaurantId, _type: "integrity_error", _actor: context.userId, _details: { operation: "verification_manager", capturedAt: snap.capturedAt } });
    const { data: agency } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    const { data: archives } = await admin.from("pos_fiscal_archives").select("id, created_at, hash, kind, period_key, signature").eq("restaurant_id", data.restaurantId).order("created_at", { ascending: false }).limit(50);
    const { data: closures } = await admin.from("pos_fiscal_closures").select("id, kind, period_key, sequence, totals, gt_perpetual, hash").eq("restaurant_id", data.restaurantId).order("sequence", { ascending: false }).limit(30);
    let publicKey: string | null = null;
    try { const { archiveKeys } = await import("./pos-archive-sign.server"); publicKey = archiveKeys().publicKeyPem; } catch { publicKey = null; }
    return { valid, checkedAt: snap.capturedAt, receipts: snap.receipts.length, events: snap.jet.length, corrections: snap.corrections?.length ?? 0, closures: closures ?? [], publicKey, head: snap.head, archives: archives ?? [], agency: agency === true };
  });

/** Record each ticket/report print in the JET; duplicates are flagged as such. Any POS user may log their own prints. */
export const logPosPrint = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => rid.extend({ kind: z.enum(POS_PRINT_EVENTS), orderId: z.string().uuid().optional(), sessionId: z.string().uuid().optional(), ok: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertPosAccess(context.supabase, context.userId, data.restaurantId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let number: number | null = null;
    if (data.orderId) {
      const { data: o } = await supabaseAdmin.from("orders").select("pos_receipt_number").eq("id", data.orderId).eq("restaurant_id", data.restaurantId).eq("source", "pos").maybeSingle();
      if (!o) throw new Error("Ticket introuvable.");
      number = o.pos_receipt_number;
    }
    const { error } = await supabaseAdmin.rpc("pos_append_jet", { _restaurant: data.restaurantId, _type: data.kind, _actor: context.userId, _details: { orderId: data.orderId ?? null, number, sessionId: data.sessionId ?? null, printed: data.ok } });
    if (error) throw new Error("Journalisation de l’impression impossible.");
    return { ok: true };
  });
