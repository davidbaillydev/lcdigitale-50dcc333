import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { createHash, createHmac, timingSafeEqual } from "crypto";

/**
 * Webhook Vapi (assistant téléphonique IA) — un par restaurant.
 * Sécurité : en-tête x-vapi-secret comparé en temps constant à la clé du restaurant ; canal et restaurant doivent être actifs.
 * Outils exposés à l'assistant : get_menu, quote_order, create_order. Les prix sont toujours recalculés ici.
 */
const lineSchema = z.object({ itemId: z.string().max(80), qty: z.number().int().min(1).max(50), sel: z.record(z.string(), z.array(z.string().max(60)).max(12)).optional(), notes: z.string().max(200).optional() });
const quoteOrderArgs = z.object({
  mode: z.enum(["pickup", "delivery"]),
  slot: z.string().max(40).optional(),
  address: z.string().trim().max(200).optional(),
  postal_code: z.string().trim().max(10).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  notes: z.string().trim().max(500).optional(),
  lines: z.array(lineSchema).min(1).max(40),
});
const orderArgs = quoteOrderArgs.extend({
  customer_name: z.string().trim().min(2).max(80),
  phone: z.string().trim().regex(/^[0-9 +().-]{8,20}$/),
  quote_token: z.string().min(1).max(2000),
  customer_confirmed: z.literal(true),
});

type ToolCall = { id: string; function?: { name?: string; arguments?: unknown }; name?: string; arguments?: unknown };

export const Route = createFileRoute("/api/public/vapi/$restaurantId")({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        if (!z.string().uuid().safeParse(params.restaurantId).success) return new Response("Not found", { status: 404 });
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: ch } = await supabaseAdmin.from("restaurant_voice_channels").select("enabled, webhook_secret, calls_count").eq("restaurant_id", params.restaurantId).maybeSingle();
        const given = request.headers.get("x-vapi-secret") ?? "";
        const ok = !!ch && given.length === ch.webhook_secret.length && timingSafeEqual(Buffer.from(given), Buffer.from(ch.webhook_secret));
        if (!ok) return new Response("Unauthorized", { status: 401 });
        if (!ch.enabled) return Response.json({ error: "Canal désactivé" }, { status: 403 });

        // Mode test (Console Agence) : aucune écriture en base, commande simulée.
        const dryRun = request.headers.get("x-lc-test") === "1";
        const body = (await request.json().catch(() => null)) as { message?: { type?: string; toolCallList?: ToolCall[]; toolCalls?: ToolCall[]; durationSeconds?: number; endedReason?: string; call?: { id?: string; customer?: { number?: string } } } } | null;
        const msg = body?.message;
        if (!msg) return new Response("Bad request", { status: 400 });
        const callId = typeof msg.call?.id === "string" ? msg.call.id.slice(0, 100) : null;
        const caller = typeof msg.call?.customer?.number === "string" ? msg.call.customer.number.slice(0, 30) : null;
        if (msg.type === "end-of-call-report") {
          if (dryRun) return Response.json({ ok: true, dry_run: true });
          await supabaseAdmin.from("restaurant_voice_channels").update({ calls_count: ch.calls_count + 1, last_call_at: new Date().toISOString() }).eq("restaurant_id", params.restaurantId);
          if (callId) {
            const { data: cur } = await supabaseAdmin.from("restaurant_voice_calls").select("order_number").eq("restaurant_id", params.restaurantId).eq("call_id", callId).maybeSingle();
            const dur = typeof msg.durationSeconds === "number" ? Math.round(msg.durationSeconds) : null;
            await supabaseAdmin.from("restaurant_voice_calls").upsert({
              restaurant_id: params.restaurantId, call_id: callId, caller, duration_seconds: dur,
              ended_reason: typeof msg.endedReason === "string" ? msg.endedReason.slice(0, 80) : null,
              status: cur?.order_number ? "commande" : "sans commande", updated_at: new Date().toISOString(),
            }, { onConflict: "restaurant_id,call_id" });
          }
          return Response.json({ ok: true });
        }
        if (msg.type !== "tool-calls") return Response.json({ ok: true });

        const { RESTAURANT_COLUMNS, isItemAvailable, availableSlots, DELIVERY_FULL_MSG } = await import("@/lib/shop");
        const { getCatalog } = await import("@/lib/catalogs");
        const { calculateVoiceQuote } = await import("@/lib/voice-quote");
        const { loadOptionData, withOptions } = await import("@/lib/menu-options");
        const { data: rRow } = await supabaseAdmin.from("restaurants").select(RESTAURANT_COLUMNS).eq("id", params.restaurantId).eq("active", true).maybeSingle();
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const r = rRow as any;
        if (!r) return Response.json({ results: [] });
        const catalog = withOptions(getCatalog(r), await loadOptionData(supabaseAdmin, r.id));
        const { data: stockRows } = await supabaseAdmin.from("menu_stock").select("item_id").eq("restaurant_id", r.id).eq("sold_out", true);
        const soldOut = new Set((stockRows ?? []).map((row) => row.item_id));

        const results = [];
        for (const call of msg.toolCallList ?? msg.toolCalls ?? []) {
          const name = call.function?.name ?? call.name;
          let raw = call.function?.arguments ?? call.arguments ?? {};
          if (typeof raw === "string") { try { raw = JSON.parse(raw); } catch { raw = {}; } }
          let result: unknown;
          try {
            if (name === "get_menu") {
              result = catalog.categories.map((c) => ({
                category: c.label,
                items: c.items.filter((i) => !i.hidden).map((i) => ({ itemId: i.id, name: i.name, price: i.price, description: i.desc, allergens: i.allergens ?? "non renseignés", sold_out: soldOut.has(i.id), available_now: isItemAvailable(i),
                  options: i.options?.map((o) => ({ groupId: o.id, label: o.label, min: o.min, max: o.max, choices: o.choices.map((ch) => ({ id: ch.id, label: ch.label, extra: ch.price })) })) })),
              }));
            } else if (name === "quote_order" || name === "create_order") {
              const a = (name === "quote_order" ? quoteOrderArgs.parse(raw) : orderArgs.parse(raw)) as z.infer<typeof orderArgs>;
              if (a.mode === "delivery") { const { featuresOf } = await import("@/lib/features"); if (!featuresOf(r.enabled_features).livraison) throw new Error("La livraison n’est pas activée pour ce restaurant."); }
              const normalizedArgs = quoteOrderArgs.parse(a);
              let quote = calculateVoiceQuote(r, catalog, a, soldOut);
              if (a.mode === "delivery") {
                const { deliveryLoad, isFull } = await import("@/lib/delivery-capacity.server");
                const load = await deliveryLoad(supabaseAdmin, r);
                if (isFull(load, quote.slot)) {
                  const next = quote.asap ? availableSlots(r, "delivery").find((slot) => new Date(slot) > new Date(quote.slot) && !isFull(load, slot)) : undefined;
                  if (!next) throw new Error(DELIVERY_FULL_MSG);
                  quote = calculateVoiceQuote(r, catalog, { ...a, slot: next }, soldOut);
                }
              }
              const canonical = (value: unknown): string => {
                if (value === undefined) return "null";
                if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
                if (value !== null && typeof value === "object") {
                  const record = value as Record<string, unknown>;
                  return "{" + Object.keys(record).sort().map((k) => JSON.stringify(k) + ":" + canonical(record[k])).join(",") + "}";
                }
                return JSON.stringify(value) ?? "null";
              };
              const payloadHash = createHash("sha256").update(canonical(normalizedArgs)).digest("hex");
              const quoteHash = createHash("sha256").update(canonical({ items: quote.items, subtotal: quote.subtotal, delivery_fee: quote.delivery_fee, service_fee: quote.service_fee, total: quote.total, currency: quote.currency, slot: quote.slot, asap: quote.asap })).digest("hex");
              if (name === "create_order") {
                const parts = a.quote_token.split(".");
                if (parts.length !== 2) throw new Error("Devis invalide : veuillez refaire le récapitulatif.");
                const expected = createHmac("sha256", ch.webhook_secret).update(parts[0]).digest();
                const supplied = Buffer.from(parts[1], "base64url");
                if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) throw new Error("Devis invalide.");
                let token: { exp: number; requestHash: string; quoteHash: string };
                try { token = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); } catch { throw new Error("Devis invalide."); }
                if (token.exp < Date.now() || token.requestHash !== payloadHash || token.quoteHash !== quoteHash) throw new Error("Le devis a expiré ou les prix, disponibilités ou le créneau ont changé. Demandez un nouveau devis et faites confirmer le nouveau total.");
              }
              if (name === "quote_order") {
                const payload = Buffer.from(JSON.stringify({ exp: Date.now() + 300000, requestHash: payloadHash, quoteHash })).toString("base64url");
                const signature = createHmac("sha256", ch.webhook_secret).update(payload).digest("base64url");
                result = { ok: true, quote_only: true, quote_token: payload + "." + signature, items: quote.items, subtotal: quote.subtotal, delivery_fee: quote.delivery_fee, service_fee: quote.service_fee, total: quote.total, currency: quote.currency, ready_at: quote.slot, payment: "Paiement au retrait ou à la livraison. Le devis ne crée aucune commande et ne réserve pas le créneau.", valid_for_seconds: 300 };
              } else if (dryRun) {
                result = { ok: true, dry_run: true, order_number: null, total: quote.total, currency: quote.currency, ready_at: quote.slot, items: quote.items, payment: "Simulation uniquement : aucune commande créée." };
              } else {
                if (!callId) throw new Error("Identifiant d'appel manquant : impossible de sécuriser la création contre les doublons.");
                const { data: previousCall } = await supabaseAdmin.from("restaurant_voice_calls").select("order_number").eq("restaurant_id", r.id).eq("call_id", callId).maybeSingle();
                if (previousCall?.order_number) {
                  result = { ok: true, already_created: true, order_number: previousCall.order_number, total: quote.total, currency: quote.currency, ready_at: quote.slot, payment: "Commande déjà enregistrée pour cet appel." };
                } else {
                  const { data: row, error } = await supabaseAdmin.from("orders").insert({ restaurant_id: r.id, currency: quote.currency, customer_name: a.customer_name, phone: a.phone, mode: a.mode, address: a.mode === "delivery" ? a.address ?? null : null, postal_code: a.mode === "delivery" ? a.postal_code ?? null : null, city: quote.city, delivery_lat: a.mode === "delivery" ? a.lat ?? null : null, delivery_lng: a.mode === "delivery" ? a.lng ?? null : null, zone_name: quote.zone_name, slot: quote.slot, asap: quote.asap, items: quote.items, notes: a.notes || null, subtotal: quote.subtotal, delivery_fee: quote.delivery_fee, service_fee: quote.service_fee, discount: 0, total: quote.total, payment_method: "on_site", source: "phone", status: r.config?.autoAccept ? "accepted" : "new" }).select("id, order_number").single();
                  if (error) { console.error(error); throw new Error("Impossible d'enregistrer la commande."); }
                  { const { sendRestaurantNewOrder } = await import("@/lib/order-email.server"); await sendRestaurantNewOrder(supabaseAdmin, row.id).catch((e) => console.error(e)); }
                  { const { notifyStaffOrder } = await import("@/lib/staff-push.server"); await notifyStaffOrder(supabaseAdmin, row.id).catch((e) => console.error("staff push", e)); }
                  await supabaseAdmin.from("restaurant_voice_calls").upsert({ restaurant_id: r.id, call_id: callId, caller, order_number: row.order_number, status: "commande", updated_at: new Date().toISOString() }, { onConflict: "restaurant_id,call_id" });
                  result = { ok: true, order_number: row.order_number, total: quote.total, currency: quote.currency, ready_at: quote.slot, payment: "Paiement au retrait ou à la livraison" };
                }
              }
            } else {
              result = { error: `Outil inconnu : ${name}` };
            }
          } catch (e) {
            result = { error: e instanceof z.ZodError ? "Informations incomplètes : nom, téléphone, mode et plats requis." : (e as Error).message };
          }
          results.push({ toolCallId: call.id, result: JSON.stringify(result) });
        }
        return Response.json({ results });
      },
    },
  },
});
