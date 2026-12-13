import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { selectWave, waveSizeSchema } from "@/lib/campaign-waves";
import { concernsRestaurant, CUSTOMER_ANNOUNCEMENT_SCOPES, isCustomerScope } from "@/lib/customer-announcements";
import { greetingText } from "@/lib/email-templates";
import { normalizePublicOrigin } from "@/lib/whatsapp-access";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function assertAgency(supabase: any, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (!data) throw new Error("Réservé à l'agence");
}

export type AgencyCustomerAnnouncement = {
  id: string; title: string; body: string; requiredFeature: string | null; status: "draft" | "published" | "archived"; createdAt: string; publishedAt: string | null;
  waves: { restaurantId: string; sent: number; state: "idle" | "sending" | "uncertain"; pending: number; error: string | null }[];
};
export type CustomerAnnouncementRestaurant = { id: string; name: string; city: string | null; scopes: string[]; consenting: number };

/** Console agence : brouillons clients, annonces publiées, contacts consentants et avancement des envois par restaurant. */
export const listCustomerAnnouncements = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ announcements: AgencyCustomerAnnouncement[]; restaurants: CustomerAnnouncementRestaurant[] }> => {
    await assertAgency(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [a, waves, rs] = await Promise.all([
      context.supabase.from("customer_announcements").select("id, title, body, required_feature, status, created_at, published_at").order("created_at", { ascending: false }).limit(200),
      supabaseAdmin.from("customer_announcement_waves").select("announcement_id, restaurant_id, sent, state, pending_emails, error").limit(5000),
      context.supabase.from("restaurants").select("id, name, city, enabled_features").eq("active", true).order("sort_order").order("name"),
    ]);
    if (a.error || waves.error || rs.error) throw new Error("Chargement des annonces clients impossible");
    const restaurants = await Promise.all((rs.data ?? []).map(async (r) => {
      const { count } = await supabaseAdmin.from("restaurant_customers").select("id", { count: "exact", head: true }).eq("restaurant_id", r.id).eq("marketing_consent", true).not("email", "is", null);
      return { id: r.id, name: r.name, city: r.city, scopes: CUSTOMER_ANNOUNCEMENT_SCOPES.map(([k]) => k as string).filter((k) => concernsRestaurant(k, r.enabled_features)), consenting: count ?? 0 };
    }));
    return {
      restaurants,
      announcements: (a.data ?? []).map((x) => ({
        id: x.id, title: x.title, body: x.body, requiredFeature: x.required_feature, status: x.status as AgencyCustomerAnnouncement["status"], createdAt: x.created_at, publishedAt: x.published_at,
        waves: (waves.data ?? []).filter((w) => w.announcement_id === x.id).map((w) => ({ restaurantId: w.restaurant_id, sent: w.sent, state: w.state as "idle" | "sending" | "uncertain", pending: w.pending_emails.length, error: w.error })),
      })),
    };
  });

const content = z.object({
  title: z.string().trim().min(3).max(90), body: z.string().trim().min(10).max(600),
  requiredFeature: z.string().nullable().refine((v) => v === null || isCustomerScope(v), "Module inconnu"),
});

/** Crée ou modifie un brouillon client ; une annonce publiée ne se modifie plus. */
export const saveCustomerAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => content.extend({ id: z.string().uuid().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAgency(context.supabase, context.userId);
    const row = { title: data.title, body: data.body, required_feature: data.requiredFeature, updated_at: new Date().toISOString() };
    if (data.id) {
      const { data: saved, error } = await context.supabase.from("customer_announcements").update(row).eq("id", data.id).eq("status", "draft").select("id");
      if (error || !saved?.length) throw new Error("Ce brouillon n'est plus modifiable");
      return { id: data.id };
    }
    const { data: created, error } = await context.supabase.from("customer_announcements").insert(row).select("id").single();
    if (error || !created) throw new Error("Enregistrement impossible");
    return { id: created.id };
  });

/** Jette un brouillon, ou retire une annonce publiée du site de commande (les envois déjà faits restent tracés). */
export const removeCustomerAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAgency(context.supabase, context.userId);
    const { data: row } = await context.supabase.from("customer_announcements").select("status").eq("id", data.id).maybeSingle();
    if (!row) throw new Error("Annonce introuvable");
    const { error } = row.status === "draft"
      ? await context.supabase.from("customer_announcements").delete().eq("id", data.id).eq("status", "draft")
      : await context.supabase.from("customer_announcements").update({ status: "archived", updated_at: new Date().toISOString() }).eq("id", data.id);
    if (error) throw new Error("Action impossible");
    return { ok: true };
  });

/** Publication explicite : affiche le bandeau sur le site de commande. N'envoie jamais d'e-mail. */
export const publishCustomerAnnouncement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAgency(context.supabase, context.userId);
    const now = new Date().toISOString();
    const { data: published, error } = await context.supabase.from("customer_announcements")
      .update({ status: "published", published_at: now, published_by: context.userId, updated_at: now }).eq("id", data.id).eq("status", "draft").select("id");
    if (error || !published?.length) throw new Error("Cette annonce a déjà été publiée ou n'existe plus");
    return { ok: true };
  });

/** Une vague d'e-mails pour un restaurant : clients consentants uniquement, consentement relu à chaque vague, jamais deux fois la même adresse pour une annonce. */
export const sendCustomerAnnouncementWave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), restaurantId: z.string().uuid(), waveSize: waveSizeSchema }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAgency(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { brevo, brevoReady } = await import("./order-email.server");
    const { campaignHtml, unsubToken } = await import("./campaign.server");
    if (!brevoReady()) throw new Error("L'envoi d'e-mails n'est pas configuré.");
    const [{ data: a }, { data: r }, { data: setting }] = await Promise.all([
      supabaseAdmin.from("customer_announcements").select("id, title, body, required_feature, status").eq("id", data.id).maybeSingle(),
      supabaseAdmin.from("restaurants").select("id, name, slug, email, brand, logo_url, address, city, phone, active, enabled_features").eq("id", data.restaurantId).maybeSingle(),
      supabaseAdmin.from("agency_settings").select("value").eq("key", "public_domain").maybeSingle(),
    ]);
    if (!a || a.status !== "published") throw new Error("Publiez l'annonce avant d'envoyer des e-mails.");
    if (!r || !r.active) throw new Error("Ce restaurant n'est pas en ligne.");
    if (!concernsRestaurant(a.required_feature, r.enabled_features)) throw new Error("Cette annonce ne concerne pas ce restaurant.");

    const key = { announcement_id: a.id, restaurant_id: r.id };
    const { error: initError } = await supabaseAdmin.from("customer_announcement_waves").upsert(key, { onConflict: "announcement_id,restaurant_id", ignoreDuplicates: true });
    if (initError) throw new Error("Préparation de l'envoi impossible");
    const mine = () => supabaseAdmin.from("customer_announcement_waves");
    const { data: wave } = await mine().select("sent, sent_emails, state").match(key).single();
    if (!wave) throw new Error("Préparation de l'envoi impossible");
    // Verrou atomique : deux clics ou deux onglets ne lancent jamais la même vague.
    const { data: claimed } = await mine().update({ state: "sending", error: null, updated_at: new Date().toISOString() }).match(key).eq("state", "idle").eq("sent", wave.sent).select("restaurant_id");
    if (!claimed?.length) throw new Error("Un envoi est déjà en cours ou reste à vérifier dans Brevo avant de poursuivre.");

    let uncertain = false;
    try {
      const rows: { id: string; email: string; name: string | null }[] = [];
      for (let from = 0; from < 20000; from += 1000) {
        const { data: page, error } = await supabaseAdmin.from("restaurant_customers").select("id, email, name")
          .eq("restaurant_id", r.id).eq("marketing_consent", true).not("email", "is", null).order("created_at").order("id").range(from, from + 999);
        if (error) throw new Error(error.message);
        rows.push(...((page ?? []) as typeof rows));
        if (!page || page.length < 1000) break;
      }
      // Anti-doublon sur toute l'annonce : un client de deux restaurants ne la reçoit qu'une fois.
      const { data: all, error: allError } = await mine().select("sent_emails, pending_emails").eq("announcement_id", a.id);
      if (allError) throw new Error(allError.message);
      const already = (all ?? []).flatMap((w) => [...w.sent_emails, ...w.pending_emails]);
      const { recipients, remainingIds } = selectWave(rows.map((c) => c.id), rows, data.waveSize, already);
      if (recipients.length) {
        const origin = normalizePublicOrigin(typeof setting?.value === "string" ? setting.value : null);
        const html = campaignHtml({ restaurant: r.name, body: a.body, ctaUrl: `${origin}/${r.slug}`, ctaLabel: "Commander", color: (r.brand as { accent?: string } | null)?.accent, subject: a.title,
          brand: { logoUrl: r.logo_url, address: r.address, city: r.city, phone: r.phone } });
        const { error: pendingError } = await mine().update({ pending_emails: recipients.map((c) => c.email) }).match(key);
        if (pendingError) throw new Error(pendingError.message);
        let ok = false;
        try {
          ok = await brevo({ sender: { email: "contact@lcdigitale.fr", name: r.name }, ...(r.email ? { replyTo: { email: r.email, name: r.name } } : {}), subject: a.title, htmlContent: html,
            tags: [`annonce-client-${a.id}`], messageVersions: recipients.map((c) => ({
              to: [{ email: c.email, ...(c.name ? { name: c.name } : {}) }],
              params: { greeting: greetingText(c.name), unsub: `${origin}/desabonnement?c=${c.id}&t=${unsubToken(c.id)}` },
            })) }, `annonce-client-${a.id}`);
        } catch (e) { uncertain = true; throw e; }
        if (!ok) { await mine().update({ pending_emails: [] }).match(key); throw new Error("Brevo a refusé l'envoi : aucun e-mail n'est parti."); }
        uncertain = true; // partis : si l'enregistrement échoue, la vague doit être vérifiée, jamais rejouée.
      }
      const totalSent = wave.sent + recipients.length;
      const { error: saveError } = await mine().update({ sent: totalSent, sent_emails: [...wave.sent_emails, ...recipients.map((c) => c.email)], pending_emails: [], state: "idle", updated_at: new Date().toISOString() }).match(key);
      if (saveError) throw new Error(saveError.message);
      return { sent: recipients.length, totalSent, remaining: remainingIds.length };
    } catch (e) {
      const message = e instanceof Error ? e.message : "Envoi impossible";
      await mine().update({ state: uncertain ? "uncertain" : "idle", error: message, updated_at: new Date().toISOString() }).match(key);
      throw new Error(uncertain ? `${message} — Vérifiez cette vague dans Brevo avant tout nouvel envoi.` : message);
    }
  });

/** Après vérification dans Brevo : la vague douteuse est comptée comme envoyée, pour ne jamais écrire deux fois aux mêmes clients. */
export const confirmCustomerAnnouncementWave = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid(), restaurantId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertAgency(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const key = { announcement_id: data.id, restaurant_id: data.restaurantId };
    const { data: wave } = await supabaseAdmin.from("customer_announcement_waves").select("sent, sent_emails, pending_emails, state").match(key).maybeSingle();
    if (!wave || wave.state !== "uncertain") throw new Error("Aucune vague à vérifier pour ce restaurant.");
    const { data: done, error } = await supabaseAdmin.from("customer_announcement_waves")
      .update({ state: "idle", error: null, sent: wave.sent + wave.pending_emails.length, sent_emails: [...wave.sent_emails, ...wave.pending_emails], pending_emails: [], updated_at: new Date().toISOString() })
      .match(key).eq("state", "uncertain").select("restaurant_id");
    if (error || !done?.length) throw new Error("Action impossible");
    return { ok: true };
  });
