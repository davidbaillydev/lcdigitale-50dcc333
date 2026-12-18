import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Personnel : émet (ou retrouve) la facture d'une commande accessible via RLS. */
export const issueInvoice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: o } = await context.supabase.from("orders").select("id, restaurant_id").eq("id", data.orderId).maybeSingle();
    if (!o) throw new Error("Commande introuvable");
    const { data: manager } = await context.supabase.rpc("is_restaurant_manager", { _user_id: context.userId, _restaurant_id: o.restaurant_id });
    if (!manager) throw new Error("Accès réservé au gérant");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { issueForOrder } = await import("./invoice.server");
    return issueForOrder(supabaseAdmin, o.id);
  });

/** Client : accès par autorisation signée créée à la commande. */
export const getCustomerInvoice = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ orderId: z.string().uuid(), access: z.string().max(1000).optional() }).parse(d))
  .handler(async ({ data }) => {
    const { requireCustomerAccess } = await import("./customer-access.server");
    requireCustomerAccess("order", data.orderId, data.access);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { issueForOrder } = await import("./invoice.server");
    return issueForOrder(supabaseAdmin, data.orderId);
  });

const buyerSchema = z.object({
    company: z.string().trim().min(2).max(120),
    siren: z.string().trim().regex(/^\d{9}$/, "SIREN : 9 chiffres"),
    vatNumber: z.string().trim().regex(/^[A-Z]{2}[0-9A-Z]{2,13}$/, "N° TVA invalide").optional().or(z.literal("")),
    address: z.string().trim().min(3).max(200),
    postalCode: z.string().trim().regex(/^\d{5}$/, "Code postal : 5 chiffres"),
    city: z.string().trim().min(1).max(80),
    email: z.string().trim().email().max(255).optional().or(z.literal("")),
});
const b2bSchema = z.object({ invoiceId: z.string().uuid(), buyer: buyerSchema });
const codeSchema = z.object({ slug: z.string().trim().min(1).max(80), code: z.string().regex(/^[A-Za-z0-9_-]{16}$/) });

/** Client : facture ouverte par le code secret du ticket (QR), de l'e-mail « Retrouver ma facture » ou de la réponse automatique. */
export const getInvoiceByCode = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => codeSchema.parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { invoiceByCode } = await import("./invoice.server");
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    return invoiceByCode(supabaseAdmin, data.slug, data.code);
  });

/** Client : renseigne sa société sur sa propre facture, une seule fois. */
export const setInvoiceBuyerByCode = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => codeSchema.extend({ buyer: buyerSchema.omit({ email: true }) }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { setBuyerByCode } = await import("./invoice.server");
    const { vatNumber, ...rest } = data.buyer;
    return setBuyerByCode(supabaseAdmin, data.slug, data.code, { ...rest, ...(vatNumber ? { vatNumber } : {}) });
  });

/** « Retrouver ma facture » : réponse identique que la commande existe ou non ; le lien ne part qu'à l'adresse de la commande. */
export const requestInvoiceLink = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ slug: z.string().trim().min(1).max(80), email: z.string().trim().email().max(255), orderNumber: z.coerce.number().int().min(1).max(99_999_999), website: z.string().max(200).optional() }).parse(d))
  .handler(async ({ data }) => {
    if (data.website) return { ok: true }; // champ piège : rempli uniquement par les robots
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { sendInvoiceLinks } = await import("./invoice.server");
    const { getRequestHeader } = await import("@tanstack/react-start/server");
    // Durée de réponse identique qu'une commande corresponde ou non.
    await Promise.all([
      sendInvoiceLinks(supabaseAdmin, data, getRequestHeader("origin")).catch((e) => console.error("invoice link", e instanceof Error ? e.message : e)),
      new Promise((done) => setTimeout(done, 1500)),
    ]);
    return { ok: true };
  });

/** Personnel : complète l'identité B2B du client après émission (données figées intactes, complément daté et attribué). */
export const updateInvoiceBuyer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => b2bSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { data: inv } = await context.supabase.from("restaurant_invoices").select("id, restaurant_id").eq("id", data.invoiceId).maybeSingle();
    if (!inv) throw new Error("Facture introuvable");
    // La lecture RLS ne prouve pas le droit d'écrire : seul un gérant (ou l'agence) complète l'identité B2B.
    const { data: canWrite } = await context.supabase.rpc("is_restaurant_manager", { _user_id: context.userId, _restaurant_id: inv.restaurant_id });
    if (!canWrite) throw new Error("Réservé au gérant ou à l'agence");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const at = new Date().toISOString();
    const { error } = await supabaseAdmin.from("restaurant_invoices").update({ buyer_b2b: data.buyer, buyer_b2b_updated_at: at, buyer_b2b_by: context.userId }).eq("id", inv.id);
    if (error) throw new Error("Enregistrement impossible");
    return { ok: true, at };
  });
