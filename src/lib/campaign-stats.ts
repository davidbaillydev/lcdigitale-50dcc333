/** Rattache chaque commande utilisant une offre à la campagne la plus récente de cette offre envoyée avant la commande. */
export type StatCampaign = { id: string; offerId: string | null; createdAt: string };
export type StatOrder = { promoCode: string | null; createdAt: string; total: number; discount: number };
export type OfferUsage = { orders: number; revenue: number; discount: number };

export function attributeOfferUsage(campaigns: StatCampaign[], orders: StatOrder[]): Record<string, OfferUsage> {
  const out: Record<string, OfferUsage> = Object.fromEntries(campaigns.map((c) => [c.id, { orders: 0, revenue: 0, discount: 0 }]));
  const sorted = [...campaigns].filter((c) => c.offerId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const o of orders) {
    if (!o.promoCode?.startsWith("AUTO-")) continue;
    const offerId = o.promoCode.slice(5);
    let owner: StatCampaign | undefined;
    for (const c of sorted) if (c.offerId === offerId && c.createdAt <= o.createdAt) owner = c;
    if (!owner) continue;
    const u = out[owner.id]!;
    u.orders += 1; u.revenue = Math.round((u.revenue + o.total) * 100) / 100; u.discount = Math.round((u.discount + o.discount) * 100) / 100;
  }
  return out;
}

export const brevoTag = (campaignId: string) => `camp-${campaignId}`;
export const rate = (part: number, whole: number) => whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
