import { useMoney } from "@/lib/money-context";
import { Link } from "@tanstack/react-router";
import { Minus, Plus, ShoppingBag } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { useCart } from "@/lib/cart";
import { CartSuggestions } from "@/components/CartSuggestions";
import { selectedExtras, selectionLines, unitPrice } from "@/lib/menu";
import { bestAutoDiscount, campaignOffer } from "@/lib/promo";

export function CartLines() {
  const euro = useMoney();
  const { lines, setQty, catalog } = useCart();
  if (!lines.length) return <p className="py-10 text-center text-muted-foreground">Votre panier est vide.</p>;
  return (
    <ul className="divide-y divide-border">
      {lines.map((l) => {
        const item = catalog.itemsById[l.itemId];
        if (!item) return null;
        return (
          <li key={l.key} className="flex gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{item.name}{selectedExtras(item, l.sel).size ? ` — Taille ${selectedExtras(item, l.sel).size!.name}` : ""}</p>
              {selectionLines(item, l.sel, euro).map((d) => (
                <p key={d} className="text-xs text-muted-foreground">{d}</p>
              ))}
              <p className="mt-1 text-sm text-primary">{euro(unitPrice(item, l.sel) * l.qty)}</p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button size="icon" variant="secondary" className="h-8 w-8" onClick={() => setQty(l.key, l.qty - 1)} aria-label="Retirer"><Minus /></Button>
              <span className="w-6 text-center text-sm">{l.qty}</span>
              <Button size="icon" variant="secondary" className="h-8 w-8" onClick={() => setQty(l.key, l.qty + 1)} aria-label="Ajouter"><Plus /></Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function CartSheet() {
  const euro = useMoney();
  const { count, subtotal, restaurant, campaignOfferId, lines, catalog } = useCart();
  const offer = campaignOffer(restaurant.config.marketing, campaignOfferId);
  const preview = offer?.enabled && !offer.modes?.length ? bestAutoDiscount([{ ...offer, modes: [], paymentMethod: "all" }], {
    subtotal, channel: "web", now: new Date(), offerId: offer.id, paymentMethod: "card",
    lines: lines.flatMap((l) => { const item = catalog.itemsById[l.itemId]; return item ? [{ id: l.itemId, total: Math.round(unitPrice(item, l.sel) * l.qty * 100) / 100 }] : []; }),
    categoryIdOf: (id) => catalog.categories.find((c) => c.items.some((i) => i.id === id))?.id,
  }) : null;
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button className="relative font-semibold">
          <ShoppingBag /> Panier
          {count > 0 && <span className="ml-1 rounded-full bg-accent px-2 text-xs text-accent-foreground">{count}</span>}
        </Button>
      </SheetTrigger>
      <SheetContent className="flex w-full flex-col sm:max-w-md">
        <SheetHeader><SheetTitle className="font-display text-3xl">Votre panier</SheetTitle></SheetHeader>
        <div className="flex-1 overflow-y-auto px-4"><CartLines /><CartSuggestions className="pb-4" /></div>
        <div className="space-y-3 border-t border-border p-4">
          {offer?.enabled && <div className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-sm">
            <p className="font-semibold text-primary">{offer.name} · offre activée</p>
            {preview && <div className="mt-1 flex items-center justify-between gap-3"><span><span className="mr-2 text-muted-foreground line-through">{euro(subtotal)}</span><b>{euro(Math.max(0, subtotal - preview.discount))}</b></span><span className="font-semibold text-primary">-{euro(preview.discount)}</span></div>}
            {offer.paymentMethod === "card" && <p className="mt-1 text-xs text-muted-foreground">Remise incluse avec le paiement par carte.</p>}
          </div>}
          <div className="flex justify-between font-semibold"><span>Sous-total</span><span>{euro(subtotal)}</span></div>
          <Button asChild size="lg" className="w-full font-semibold" disabled={!count}>
            <Link to="/$slug/commande" params={{ slug: restaurant.slug }} search={{ offre: campaignOfferId }}>Commander</Link>
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
