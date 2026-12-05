import { featuresOf } from "./features";
import { loyaltyRedemption, loyaltySettings } from "./loyalty";
import type { LoyaltySettings } from "./loyalty";

export async function sha256(v: string) {
  const { createHash } = await import("crypto");
  return createHash("sha256").update(v).digest("hex");
}

type R = { id: string; enabled_features?: unknown; config: { loyalty?: Partial<LoyaltySettings> } };

/** Résout la remise fidélité côté serveur à partir du jeton de carte. */
export async function resolveLoyalty(db: any, r: R, token: string | undefined, payable: number, promoDiscount: number, use = true) {
  const none = { loyalty_account_id: null as string | null, loyalty_points_used: 0, loyalty_discount: 0 };
  if (!token || !featuresOf(r.enabled_features).loyalty) return none;
  const { data: acc } = await db.from("loyalty_accounts").select("id,balance").eq("restaurant_id", r.id).eq("card_token_hash", await sha256(token)).maybeSingle();
  if (!acc) return none;
  const red = use && loyaltyRedemption(acc.balance, payable, loyaltySettings(r.config.loyalty), promoDiscount);
  return red ? { loyalty_account_id: acc.id, loyalty_points_used: red.points, loyalty_discount: red.discount } : { ...none, loyalty_account_id: acc.id };
}
