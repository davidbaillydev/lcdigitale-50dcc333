import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { aggregateKaito, kaitoWindow, type KaitoInput, type KaitoOrder, type KaitoReport } from "./kaito-manager";
import { currencyOf, currencySchema } from "./money";

export async function authenticateKaito(request: Request) {
  const header = request.headers.get("Authorization");
  if (!header?.startsWith("Bearer ")) throw new Error("Connexion requise.");
  const token = header.slice(7), url = process.env["SUPABASE_URL"], key = process.env["SUPABASE_PUBLISHABLE_KEY"];
  if (!url || !key) throw new Error("Service indisponible.");
  const db = createClient<Database>(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: {
    headers: { Authorization: header }, fetch: (input, init) => { const headers = new Headers(init?.headers); headers.set("apikey", key); return fetch(input, { ...init, headers }); },
  } });
  const { data, error } = await db.auth.getClaims(token);
  const userId = data?.claims?.sub;
  if (error || !userId) throw new Error("Connexion requise.");
  return { db, userId };
}

export async function readKaitoReport(db: SupabaseClient<Database>, userId: string, input: KaitoInput): Promise<KaitoReport> {
  const { data: restaurant, error: restaurantError } = await db.from("restaurants").select("id,name,slug,logo_url,config").eq("slug", input.slug).maybeSingle();
  if (restaurantError || !restaurant) throw new Error("Restaurant inaccessible.");
  const { data: allowed, error: roleError } = await db.rpc("is_restaurant_manager", { _user_id: userId, _restaurant_id: restaurant.id });
  if (roleError || !allowed) throw new Error("Réservé au gérant ou à l’agence.");
  const window = kaitoWindow(input.period), rows: KaitoOrder[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 100; page++) {
    let query = db.from("orders").select("id,created_at,currency,status,is_test,source,mode,payment_method,payment_status,payment_ref,total,refunded_amount,items")
      .eq("restaurant_id", restaurant.id).eq("is_test", false).gte("created_at", window.queryFrom).lte("created_at", window.capturedAt).order("id").limit(1000);
    if (cursor) query = query.gt("id", cursor);
    const { data, error } = await query;
    if (error) throw new Error("Impossible de charger les commandes.");
    for (const r of data ?? []) rows.push({ ...r, source: r.source ?? "unknown", currency: r.currency ?? "EUR", refunded_amount: r.refunded_amount ?? 0 });
    const last = data?.at(-1);
    if (!last || (data?.length ?? 0) < 1000) break;
    cursor = last.id;
    if (page === 99) throw new Error("Période trop volumineuse : choisissez une période plus courte.");
  }
  const config = restaurant.config as { currency?: string } | null;
  const currencies = [...new Set([currencyOf({ config }), ...rows.flatMap((r) => { const parsed = currencySchema.safeParse(r.currency); return parsed.success ? [parsed.data] : []; })])].sort();
  const currency = input.currency ?? currencyOf({ config });
  return {
    restaurant: { name: restaurant.name, slug: restaurant.slug, logo: restaurant.logo_url }, currency, currencies, window,
    current: aggregateKaito(rows, currency, window.from, window.to), previous: aggregateKaito(rows, currency, window.previousFrom, window.previousTo), generatedAt: window.capturedAt,
  };
}