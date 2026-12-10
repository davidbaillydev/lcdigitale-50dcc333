import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { baseCategories } from "./catalogs";
import { setInlineMeatAvailability } from "./stock-meats";
import type { Category } from "./menu";

export const setInlineMeatStock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({
    restaurantId: z.string().uuid(), productId: z.string().min(1).max(80),
    groupId: z.string().min(1).max(80), choiceId: z.string().min(1).max(80), available: z.boolean(),
  }).parse(input))
  .handler(async ({ data, context }) => {
    // Same access boundary as menu_stock, including the verified kitchen PIN grant.
    const { data: allowed, error: accessError } = await context.supabase.rpc("can_access_restaurant", { _user_id: context.userId, _restaurant_id: data.restaurantId });
    if (accessError || allowed !== true) throw new Error("Accès aux ruptures refusé.");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: restaurant, error } = await supabaseAdmin.from("restaurants").select("menu,menu_key,updated_at").eq("id", data.restaurantId).single();
    if (error || !restaurant) throw new Error("Restaurant introuvable.");
    const stored = restaurant.menu as unknown as Category[] | null;
    const menu = setInlineMeatAvailability(stored?.length ? stored : baseCategories(restaurant.menu_key), data.productId, data.groupId, data.choiceId, data.available);
    const { data: saved, error: saveError } = await supabaseAdmin.from("restaurants").update({ menu: menu as unknown as import("@/integrations/supabase/types").Json }).eq("id", data.restaurantId).eq("updated_at", restaurant.updated_at).select("id").maybeSingle();
    if (saveError || !saved) throw new Error("La carte a changé : rechargez-la avant de réessayer.");
    return { ok: true };
  });