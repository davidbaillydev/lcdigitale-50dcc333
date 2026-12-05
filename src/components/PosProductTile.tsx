import { useState } from "react";
import { Plus, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { MenuItem } from "@/lib/menu";

export function PosProductTile({ item, quantity, price, onSelect }: { item: MenuItem; quantity: number; price: string; onSelect: () => void }) {
  const [failedImage, setFailedImage] = useState(false);
  const custom = (item.options?.length ?? 0) > 0 || !!item.builder;
  return (
    <Button variant="ghost" onClick={onSelect} aria-label={`${item.name}, ${price}${quantity ? `, ${quantity} dans le panier` : ""}`}
      className={cn("pos-product group", quantity > 0 && "pos-product-selected")}>
      <span className="pos-product-media">
        {item.image && !failedImage ? <img src={item.image} alt="" loading="lazy" onError={() => setFailedImage(true)} /> : <span className="pos-product-initial" aria-hidden>{item.name.slice(0, 1)}</span>}
        {quantity > 0 && <span className="pos-product-quantity">{quantity}</span>}
      </span>
      <span className="pos-product-info">
        <span className="pos-product-name">{item.name}</span>
        <span className="pos-product-bottom"><span className="font-semibold tabular-nums">{price}</span><span className="pos-product-add" title={custom ? "Personnaliser l’article" : "Ajouter l’article"}>{custom ? <SlidersHorizontal aria-hidden /> : <Plus aria-hidden />}</span></span>
      </span>
    </Button>
  );
}