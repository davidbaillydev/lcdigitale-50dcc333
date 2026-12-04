import { safeLocal, safeSession } from "@/lib/safe-storage";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { unitPrice, type Selections } from "./menu";
import { getCatalog, type Catalog } from "./catalogs";
import type { Restaurant } from "./shop";
import { useSoldOut } from "./stock";
import { withOptions } from "./menu-options";
import { useOptionData } from "./menu-options-live";
import { useQrMode, type QrMode } from "./table";
import { isEmbedded, postToParent } from "./embed";
import { useCartAnalytics } from "./cart-analytics";
import type { CartStep } from "./analytics.functions";
import { assertItemAvailable } from "./shop";
import { toast } from "sonner";

export type CartLine = { key: string; itemId: string; qty: number; sel: Selections; note?: string };
type Ctx = {
  restaurant: Restaurant;
  catalog: Catalog;
  qr: QrMode;
  lines: CartLine[];
  add: (itemId: string, sel: Selections, qty?: number) => void;
  setQty: (key: string, qty: number) => void;
  clear: () => void;
  count: number;
  subtotal: number;
  campaignOfferId?: string | undefined;
  track: (step: CartStep, page: string, orderId?: string) => void;
  resetSession: () => void;
};
const CartCtx = createContext<Ctx | null>(null);

/** Panier propre à chaque restaurant (stocké séparément sur l'appareil) */
export function CartProvider({ restaurant, offerId, children }: { restaurant: Restaurant; offerId?: string | undefined; children: ReactNode }) {
  const [campaignOfferId, setCampaignOfferId] = useState<string | undefined>();
  useEffect(() => {
    const key = `campaign-offer-${restaurant.slug}`;
    const next = offerId ?? safeSession.get(key) ?? undefined;
    setCampaignOfferId(next);
    if (next) safeSession.set(key, next);
  }, [restaurant.slug, offerId]);
  const soldOut = useSoldOut(restaurant.id);
  const qr = useQrMode(restaurant.slug, restaurant.config.qr);
  const { data: options } = useOptionData(restaurant.id);
  const catalog = useMemo<Catalog>(() => {
    const base = withOptions(getCatalog(restaurant), options);
    if (!soldOut.size) return base;
    const categories = base.categories.map((c) => ({ ...c, items: c.items.filter((i) => !soldOut.has(i.id)) })).filter((c) => c.items.length);
    return { categories, itemsById: Object.fromEntries(categories.flatMap((c) => c.items.map((i) => [i.id, i]))) };
  }, [restaurant, soldOut, options]);
  const KEY = `cart-v2-${restaurant.slug}`;
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const raw = safeLocal.get(KEY);
      setLines(raw ? (JSON.parse(raw) as CartLine[]).filter((l) => catalog.itemsById[l.itemId]) : []);
    } catch {}
    setReady(true);
  }, [KEY, catalog]);
  useEffect(() => {
    if (ready) safeLocal.set(KEY, JSON.stringify(lines));
  }, [lines, KEY, ready]);
  // Badge du bouton parent en mode intégré (aucune donnée personnelle)
  const count = lines.reduce((s, l) => s + l.qty, 0);
  useEffect(() => {
    if (ready && isEmbedded()) postToParent({ type: "lc:cart", count });
  }, [count, ready]);

  const rawSubtotal = useMemo(() => lines.reduce((s, l) => {
    const it = catalog.itemsById[l.itemId];
    return it ? s + unitPrice(it, l.sel) * l.qty : s;
  }, 0), [lines, catalog]);
  const { track, resetSession } = useCartAnalytics({ restaurantId: restaurant.id, slug: restaurant.slug, lines, catalog, total: Math.round(rawSubtotal * 100) / 100, qrActive: !!(qr.room || qr.self || qr.view) });

  const value = useMemo<Ctx>(() => {
    const subtotal = rawSubtotal;
    return {
      restaurant,
      catalog,
      qr,
      lines,
      count: lines.reduce((s, l) => s + l.qty, 0),
      subtotal: Math.round(subtotal * 100) / 100,
      campaignOfferId,
      add: (itemId, sel, qty = 1) => {
        const item = catalog.itemsById[itemId];
        if (!item) return;
        try { assertItemAvailable(item); } catch (e) { toast.error(e instanceof Error ? e.message : "Plat indisponible"); return; }
        setLines((prev) => {
          const key = itemId + JSON.stringify(sel);
          const ex = prev.find((l) => l.key === key);
          if (ex) return prev.map((l) => (l.key === key ? { ...l, qty: l.qty + qty } : l));
          return [...prev, { key, itemId, sel, qty }];
        });
      },
      setQty: (key, qty) =>
        setLines((prev) => (qty <= 0 ? prev.filter((l) => l.key !== key) : prev.map((l) => (l.key === key ? { ...l, qty } : l)))),
      clear: () => setLines([]),
      track,
      resetSession,
    };
  }, [lines, restaurant, catalog, qr, rawSubtotal, campaignOfferId, track, resetSession]);
  return <CartCtx.Provider value={value}>{children}</CartCtx.Provider>;
}

export function useCart() {
  const c = useContext(CartCtx);
  if (!c) throw new Error("useCart outside provider");
  return c;
}
