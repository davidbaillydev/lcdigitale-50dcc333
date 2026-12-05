import { bestAutoDiscount, type OrderModeKey, eligibleSubtotal, isScoped, computeDiscount, discountLabel, normalizeCode, type DiscountKind, type Marketing } from "./promo";

export type DiscountResult = { discount: number; code: string | null; label: string; error?: string };

/** Calcule la remise côté serveur : code promo prioritaire, sinon la meilleure entre remises automatiques et offre de premier achat (non cumulables). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function resolveDiscount(db: any, r: { id: string; config: { marketing?: Marketing } }, subtotal: number,
  opts: { code?: string | null | undefined; email?: string | null | undefined; phone?: string | null | undefined; channel: "web" | "kiosk"; lines?: { id: string; total: number }[] | undefined; categoryIdOf?: ((itemId: string) => string | undefined) | undefined; mode?: OrderModeKey | undefined; now?: Date | undefined; offerId?: string | undefined; paymentMethod?: "card" | "other" | undefined }): Promise<DiscountResult> {
  const code = opts.code ? normalizeCode(opts.code) : "";
  if (code) {
    const { data: p } = await db.from("restaurant_promo_codes").select("*").eq("restaurant_id", r.id).eq("code", code).maybeSingle();
    const now = Date.now();
    if (!p || !p.active) return { discount: 0, code: null, label: "", error: "Code promo invalide." };
    if ((p.starts_at && new Date(p.starts_at).getTime() > now) || (p.ends_at && new Date(p.ends_at).getTime() < now))
      return { discount: 0, code: null, label: "", error: "Ce code promo n'est plus valable." };
    if (subtotal < Number(p.min_order)) return { discount: 0, code: null, label: "", error: `Code valable dès ${Number(p.min_order).toFixed(2).replace(".", ",")} € de commande.` };
    let base = subtotal;
    if (isScoped(p.scope)) {
      base = eligibleSubtotal(p.scope, opts.lines ?? [], opts.categoryIdOf ?? (() => undefined));
      if (base <= 0) return { discount: 0, code: null, label: "", error: "Ce code ne s'applique à aucun article de votre panier." };
    }
    return { discount: computeDiscount(p.kind as DiscountKind, Number(p.value), base), code, label: `Code ${code} (${discountLabel(p.kind, Number(p.value))})` };
  }
  const auto = bestAutoDiscount(r.config.marketing?.autoDiscounts, { subtotal, mode: opts.mode, channel: opts.channel, now: opts.now ?? new Date(),
    lines: opts.lines ?? [], categoryIdOf: opts.categoryIdOf ?? (() => undefined), offerId: opts.offerId, paymentMethod: opts.paymentMethod });
  const autoRes: DiscountResult = auto ? { discount: auto.discount, code: `AUTO-${auto.id}`.slice(0, 40), label: auto.label } : { discount: 0, code: null, label: "" };
  const first = await firstOrderDiscount(db, r, subtotal, opts);
  return first.discount > autoRes.discount ? first : autoRes;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function firstOrderDiscount(db: any, r: { id: string; config: { marketing?: Marketing } }, subtotal: number, opts: { email?: string | null | undefined; phone?: string | null | undefined; channel: "web" | "kiosk" }): Promise<DiscountResult> {
  const f = r.config.marketing?.firstOrder;
  if (opts.channel !== "web" || !f?.enabled || subtotal < (f.minOrder ?? 0)) return { discount: 0, code: null, label: "" };
  const email = opts.email?.trim().toLowerCase();
  const phone = opts.phone?.replace(/\D/g, "");
  if (!email && (!phone || phone.length < 8)) return { discount: 0, code: null, label: "" };
  const eligible = () => db.from("orders").eq("restaurant_id", r.id).eq("is_test", false).not("status", "in", "(awaiting_payment,cancelled)");
  let seen = false;
  if (email) {
    const { data, error } = await eligible().select("id").ilike("email", email).limit(1);
    if (error) throw new Error(`Impossible de vérifier l'offre première commande : ${error.message}`);
    seen = !!data?.length;
  }
  if (!seen && phone && phone.length >= 8) {
    const pattern = `%${phone.split("").join("%")}%`;
    const { data, error } = await eligible().select("phone").ilike("phone", pattern);
    if (error) throw new Error(`Impossible de vérifier l'offre première commande : ${error.message}`);
    seen = (data ?? []).some((o: { phone: string | null }) => o.phone?.replace(/\D/g, "") === phone);
  }
  if (seen) return { discount: 0, code: null, label: "" };
  return { discount: computeDiscount(f.kind, f.value, subtotal), code: "PREMIERE-COMMANDE", label: `Offre première commande (${discountLabel(f.kind, f.value)})` };
}
