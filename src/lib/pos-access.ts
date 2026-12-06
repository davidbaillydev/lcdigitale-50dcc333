import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

/** Verify the caller through authenticated RLS/RPC before any privileged POS read. */
export async function assertPosAccess(db: SupabaseClient<Database>, userId: string, restaurantId: string, managerOnly = false) {
  const { data: manager, error } = await db.rpc("is_restaurant_manager", { _user_id: userId, _restaurant_id: restaurantId });
  if (error) throw new Error("Vérification de l’accès impossible.");
  if (manager) return true;
  if (!managerOnly) {
    const { data: allowed, error: accessError } = await db.rpc("can_use_pos", { _user_id: userId, _restaurant_id: restaurantId });
    if (!accessError && allowed) return false;
  }
  throw new Error(managerOnly ? "Réservé au gérant ou à l’agence." : "Accès caisse non autorisé.");
}

export function assertPosDiscount(agency: boolean, discount: unknown) {
  if (!agency && discount != null) throw new Error("Les remises manuelles sont réservées à l’agence.");
}
/** All positive manual reductions require agency permission, regardless of amount. */
export function assertManualDiscountCap(subtotal: number, manualDiscount: number, agency: boolean) {
  if (!Number.isFinite(subtotal) || !Number.isFinite(manualDiscount)) throw new Error("Montant invalide.");
  if (!agency && manualDiscount > 0) throw new Error("Les remises manuelles sont réservées à l’agence.");
}
