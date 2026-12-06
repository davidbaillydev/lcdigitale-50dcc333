import { featuresOf } from "./features";
import { loyaltyRedemption, loyaltySettings } from "./loyalty";
import type { LoyaltySettings } from "./loyalty";

export async function sha256(v: string) {
  const { createHash } = await import("crypto");
  return createHash("sha256").update(v).digest("hex");
}

/** Compte fidélité d'un restaurant correspondant à un jeton de carte (un jeton par appareil). */
export async function accountByToken(db: any, restaurantId: string, token: string) {
  const { data } = await db.from("loyalty_cards").select("loyalty_accounts!inner(id,name,balance,restaurant_id)").eq("token_hash", await sha256(token)).eq("loyalty_accounts.restaurant_id", restaurantId).maybeSingle();
  return (data?.loyalty_accounts ?? null) as { id: string; name: string | null; balance: number } | null;
}

/** Émet une nouvelle carte (nouvel appareil) sans invalider les autres. */
export async function issueCard(db: any, accountId: string) {
  const { randomBytes } = await import("crypto");
  const t = randomBytes(24).toString("base64url");
  const { error } = await db.from("loyalty_cards").insert({ account_id: accountId, token_hash: await sha256(t) });
  if (error) throw new Error("Impossible de créer la carte");
  return t;
}

type R = { id: string; enabled_features?: unknown; config: { loyalty?: Partial<LoyaltySettings> } };

/** Résout la remise fidélité côté serveur à partir du jeton de carte. */
export async function resolveLoyalty(db: any, r: R, token: string | undefined, payable: number, promoDiscount: number, use = true, card = true) {
  const none = { loyalty_account_id: null as string | null, loyalty_points_used: 0, loyalty_discount: 0 };
  if (!token || !featuresOf(r.enabled_features).loyalty) return none;
  const acc = await accountByToken(db, r.id, token);
  if (!acc) return none;
  const red = use && loyaltyRedemption(acc.balance, payable, loyaltySettings(r.config.loyalty), promoDiscount, card);
  return red ? { loyalty_account_id: acc.id, loyalty_points_used: red.points, loyalty_discount: red.discount } : { ...none, loyalty_account_id: acc.id };
}
