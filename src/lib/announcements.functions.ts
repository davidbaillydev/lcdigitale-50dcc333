import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { announcementEmailHtml, announcementRecipients } from "@/lib/announcements";
import { normalizePublicOrigin } from "@/lib/whatsapp-access";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function assertAgency(supabase: any, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!data) throw new Error("Réservé à l'agence");
}

export type EmailReport = { total: number; sent: number; failed: string[]; error?: string };
export type AgencyAnnouncement = {
  id: string; title: string; body: string; action: string; status: "draft" | "published" | "archived";
  createdAt: string; publishedAt: string | null; emailReport: EmailReport | null;
  reads: { restaurantId: string; readAt: string; by: string | null }[];
};

/** Console agence : brouillons, annonces publiées et suivi de lecture par restaurant. */
export const listAgencyAnnouncements = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAgency(context.supabase, context.userId);
    const [a, reads, rs] = await Promise.all([
      context.supabase.from("agency_announcements").select("id, title, body, action, status, created_at, published_at, email_report").order("created_at", { ascending: false }).limit(200),
      context.supabase.from("announcement_reads").select("announcement_id, restaurant_id, user_id, read_at").limit(5000),
      context.supabase.from("restaurants").select("id, name, city, active").order("sort_order").order("name"),
    ]);
    if (a.error || reads.error || rs.error) throw new Error("Chargement des annonces impossible");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const userIds = [...new Set((reads.data ?? []).map((r) => r.user_id))];
    const emails = new Map(await Promise.all(userIds.map(async (id) => {
      const { data } = await supabaseAdmin.auth.admin.getUserById(id);
      return [id, data.user?.email ?? null] as const;
    })));
    const announcements: AgencyAnnouncement[] = (a.data ?? []).map((x) => ({
      id: x.id, title: x.title, body: x.body, action: x.action, status: x.status as AgencyAnnouncement["status"],
      createdAt: x.created_at, publishedAt: x.published_at, emailReport: (x.email_report as EmailReport | null) ?? null,
      reads: (reads.data ?? []).filter((r) => r.announcement_id === x.id).map((r) => ({ restaurantId: r.restaurant_id, readAt: r.read_at, by: emails.get(r.user_id) ?? null })),
    }));
    return { announcements, restaurants: (rs.data ?? []).map((r) => ({ id: r.id, name: r.name, city: r.city, active: r.active })) };
  });

const content = z.object({ title: z.string().trim().min(3).max(90), body: z.string().trim().min(10).max(1500), action: z.string().trim().max(600) });

/** Crée ou modifie un brouillon ; une annonce publiée ne se modifie plus. */
export const saveAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => content.extend({ id: z.string().uuid().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAgency(context.supabase, context.userId);
    const row = { title: data.title, body: data.body, action: data.action, updated_at: new Date().toISOString() };
    if (data.id) {
      const { data: saved, error } = await context.supabase.from("agency_announcements").update(row).eq("id", data.id).eq("status", "draft").select("id");
      if (error || !saved?.length) throw new Error("Ce brouillon n'est plus modifiable");
      return { id: data.id };
    }
    const { data: created, error } = await context.supabase.from("agency_announcements").insert(row).select("id").single();
    if (error || !created) throw new Error("Enregistrement impossible");
    return { id: created.id };
  });

/** Jette un brouillon, ou retire une annonce publiée de l'affichage des restaurants (le suivi est conservé). */
export const removeAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAgency(context.supabase, context.userId);
    const { data: row } = await context.supabase.from("agency_announcements").select("status").eq("id", data.id).maybeSingle();
    if (!row) throw new Error("Annonce introuvable");
    const { error } = row.status === "draft"
      ? await context.supabase.from("agency_announcements").delete().eq("id", data.id).eq("status", "draft")
      : await context.supabase.from("agency_announcements").update({ status: "archived", updated_at: new Date().toISOString() }).eq("id", data.id);
    if (error) throw new Error("Action impossible");
    return { ok: true };
  });

/** Publication explicite par l'agence : affichage chez tous les restaurants, puis un seul e-mail par gérant. */
export const publishAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), sendEmail: z.boolean() }).parse(d))
  .handler(async ({ data, context }): Promise<{ email: EmailReport | null }> => {
    await assertAgency(context.supabase, context.userId);
    const now = new Date().toISOString();
    const { data: published, error } = await context.supabase.from("agency_announcements")
      .update({ status: "published", published_at: now, published_by: context.userId, updated_at: now })
      .eq("id", data.id).eq("status", "draft").select("id, title, body, action");
    const a = published?.[0];
    if (error || !a) throw new Error("Cette annonce a déjà été publiée ou n'existe plus");
    if (!data.sendEmail) return { email: null };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Verrou d'envoi : un second appel ne renvoie jamais l'e-mail.
    const { data: claimed } = await supabaseAdmin.from("agency_announcements").update({ email_started_at: now }).eq("id", a.id).is("email_started_at", null).select("id");
    if (!claimed?.length) return { email: null };
    const { brevo, brevoReady } = await import("./order-email.server");
    const save = async (report: EmailReport) => { await supabaseAdmin.from("agency_announcements").update({ email_report: report }).eq("id", a.id); return { email: report }; };
    if (!brevoReady()) return save({ total: 0, sent: 0, failed: [], error: "Envoi d'e-mails non configuré" });

    const [{ data: rs }, { data: members }, { data: setting }] = await Promise.all([
      supabaseAdmin.from("restaurants").select("id, active, email"),
      supabaseAdmin.from("restaurant_members").select("restaurant_id, user_id").eq("role", "manager"),
      supabaseAdmin.from("agency_settings").select("value").eq("key", "public_domain").maybeSingle(),
    ]);
    const ids = [...new Set((members ?? []).map((m) => m.user_id))];
    const emails = new Map(await Promise.all(ids.map(async (id) => {
      const { data: u } = await supabaseAdmin.auth.admin.getUserById(id);
      return [id, u.user?.email ?? null] as const;
    })));
    const recipients = announcementRecipients(rs ?? [], (members ?? []).map((m) => ({ restaurant_id: m.restaurant_id, email: emails.get(m.user_id) })));
    const html = announcementEmailHtml(a, `${normalizePublicOrigin(typeof setting?.value === "string" ? setting.value : null)}/espace`);
    const failed: string[] = [];
    for (const email of recipients) {
      let ok = false;
      try { ok = await brevo({ sender: { email: "contact@lcdigitale.fr", name: "LC Digitale" }, to: [{ email }], subject: `Nouveauté sur votre plateforme : ${a.title}`, htmlContent: html }, `annonce-${a.id}`); }
      catch (e) { console.error("Annonce : envoi impossible", e); }
      if (!ok) failed.push(email);
    }
    return save({ total: recipients.length, sent: recipients.length - failed.length, failed });
  });
