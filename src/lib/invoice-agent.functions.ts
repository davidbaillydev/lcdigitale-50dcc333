import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { AgentRunReport } from "./invoice-agent.server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function assertAgency(supabase: any, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!data) throw new Error("Réservé à l'agence");
}

export type AgentMessage = {
  id: string; threadId: string; mailbox: string; fromEmail: string; fromName: string; subject: string; snippet: string;
  receivedAt: string | null; status: string; reason: string; restaurantId: string | null; orders: number; repliedAt: string | null; createdAt: string;
};
const COLS = "id, thread_id, mailbox, from_email, from_name, subject, snippet, received_at, status, reason, restaurant_id, order_ids, replied_at, created_at";
type Row = { id: string; thread_id: string; mailbox: string; from_email: string; from_name: string; subject: string; snippet: string; received_at: string | null; status: string; reason: string; restaurant_id: string | null; order_ids: string[]; replied_at: string | null; created_at: string };
const dto = (m: Row): AgentMessage => ({ id: m.id, threadId: m.thread_id, mailbox: m.mailbox, fromEmail: m.from_email, fromName: m.from_name, subject: m.subject, snippet: m.snippet, receivedAt: m.received_at, status: m.status, reason: m.reason, restaurantId: m.restaurant_id, orders: m.order_ids.length, repliedAt: m.replied_at, createdAt: m.created_at });

/** Console agence : état de l'agent, boîtes surveillées, cas en attente et historique des réponses. */
export const getInvoiceAgent = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAgency(context.supabase, context.userId);
    const [s, boxes, pending, history, rs] = await Promise.all([
      context.supabase.from("invoice_agent_settings").select("enabled, updated_at, last_run_at, last_run_report").eq("id", true).maybeSingle(),
      context.supabase.from("invoice_agent_mailboxes").select("address, restaurant_id").order("address"),
      context.supabase.from("invoice_agent_messages").select(COLS).in("status", ["pending", "uncertain", "processing", "replying"]).order("created_at", { ascending: false }).limit(100),
      context.supabase.from("invoice_agent_messages").select(COLS).in("status", ["replied", "duplicate", "resolved"]).order("created_at", { ascending: false }).limit(100),
      context.supabase.from("restaurants").select("id, name, active").order("name"),
    ]);
    if (s.error || boxes.error || pending.error || history.error || rs.error) throw new Error("Chargement impossible");
    const { invoiceAgentConnected } = await import("./invoice-agent.server");
    return {
      enabled: !!s.data?.enabled, since: s.data?.updated_at ?? null, lastRunAt: s.data?.last_run_at ?? null,
      lastRun: (s.data?.last_run_report as AgentRunReport | null) ?? null, connected: invoiceAgentConnected(),
      mailboxes: (boxes.data ?? []).map((b) => ({ address: b.address, restaurantId: b.restaurant_id })),
      pending: (pending.data ?? []).map(dto), history: (history.data ?? []).map(dto),
      restaurants: (rs.data ?? []).map((r) => ({ id: r.id, name: r.name, active: r.active })),
    };
  });

/** Marche/arrêt : l'agent ne traite que les messages reçus après son allumage. */
export const setInvoiceAgentEnabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ enabled: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAgency(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { invoiceAgentConnected } = await import("./invoice-agent.server");
    if (data.enabled && !invoiceAgentConnected()) throw new Error("La boîte mail n'est pas encore reliée à l'application.");
    const { error } = await supabaseAdmin.from("invoice_agent_settings").update({ enabled: data.enabled, updated_at: new Date().toISOString(), updated_by: context.userId }).eq("id", true);
    if (error) throw new Error("Enregistrement impossible");
    return { enabled: data.enabled };
  });

export const saveInvoiceAgentMailbox = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ address: z.string().trim().toLowerCase().email().max(255), restaurantId: z.string().uuid().nullable(), remove: z.boolean().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAgency(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = data.remove
      ? await supabaseAdmin.from("invoice_agent_mailboxes").delete().eq("address", data.address)
      : await supabaseAdmin.from("invoice_agent_mailboxes").upsert({ address: data.address, restaurant_id: data.restaurantId });
    if (error) throw new Error("Enregistrement impossible");
    return { ok: true };
  });

/** Cas repris à la main : sort de la liste d'attente, sans rien envoyer. */
export const resolveInvoiceAgentMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAgency(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin.from("invoice_agent_messages").update({ status: "resolved", resolved_at: new Date().toISOString(), resolved_by: context.userId }).eq("id", data.id).in("status", ["pending", "uncertain", "processing", "replying"]).select("id");
    if (error || !rows?.length) throw new Error("Ce cas n'est plus en attente");
    return { ok: true };
  });

/** Passage immédiat, avec les mêmes règles que le passage planifié (ne fait rien si l'agent est arrêté). */
export const runInvoiceAgentNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAgency(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { runInvoiceAgent } = await import("./invoice-agent.server");
    return runInvoiceAgent(supabaseAdmin);
  });
