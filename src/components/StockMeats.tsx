import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { inlineMeatStockGroups, meatStockGroups } from "@/lib/stock-meats";
import { setInlineMeatStock } from "@/lib/stock-meats.functions";
import type { Category } from "@/lib/menu";
import type { OptionData, OptionItemRow } from "@/lib/menu-options";

export function StockMeats({ restaurantId, search, data, reload, isLoading, error, productId, productName, categories = [], reloadCatalog }: { restaurantId: string; search: string; data: OptionData; reload: () => void; isLoading: boolean; error: boolean; productId?: string; productName?: string; categories?: Category[]; reloadCatalog?: () => Promise<unknown> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const saveInline = useServerFn(setInlineMeatStock);
  const groups = [
    ...meatStockGroups(data, productId).map((group) => ({ ...group, key: group.id, inlineProductId: "" })),
    ...inlineMeatStockGroups(categories, productId).map((group) => ({ id: group.id, name: productId ? group.label : `${group.productName} — ${group.label}`, items: group.items, key: `${group.productId}-${group.id}`, inlineProductId: group.productId })),
  ];
  const visible = groups.map((group) => ({ ...group, items: group.items.filter((item) => !search || item.name.toLowerCase().includes(search) || group.name.toLowerCase().includes(search)) })).filter((group) => group.items.length);
  const toggle = async (item: OptionItemRow, available: boolean, inlineProductId: string) => {
    setBusy(item.id);
    try {
      if (inlineProductId) {
        await saveInline({ data: { restaurantId, productId: inlineProductId, groupId: item.group_id, choiceId: item.id, available } });
        await reloadCatalog?.();
      } else {
        const result = await supabase.from("option_items").update({ is_available: available }).eq("restaurant_id", restaurantId).eq("id", item.id).select("id");
        if (result.error || !result.data?.length) throw new Error("Modification refusée");
        reload();
      }
      toast.success(`${item.name} : ${available ? "de nouveau disponible" : "en rupture"}`);
    } catch {
      toast.error("Modification de la viande impossible, réessayez.");
    } finally {
      setBusy(null);
    }
  };

  if (productId && !isLoading && !error && !groups.length) return null;
  return <section aria-label={productName ? `Viandes — ${productName}` : "Ruptures des viandes"} className={productId ? "w-full border-l-2 border-border pl-3 pb-2" : "border-b border-border pb-4"}>
    {!productId && <><h3 className="text-base font-semibold">Viandes au choix</h3>
    <p className="mt-1 text-sm text-muted-foreground">Une viande épuisée ne peut plus être choisie. Les autres viandes restent disponibles. Chaque groupe se règle séparément.</p></>}
    {isLoading && <p role="status" className="py-3 text-sm text-muted-foreground">Chargement des viandes…</p>}
    {error && <div role="alert" className="py-3 text-sm"><p>Impossible de charger les viandes.</p><Button variant="outline" size="sm" className="mt-2" onClick={reload}>Réessayer</Button></div>}
    {!isLoading && !error && !groups.length && <p className="py-3 text-sm text-muted-foreground">Aucun choix de viande configuré dans les groupes d’options.</p>}
    {!isLoading && !error && groups.length > 0 && !visible.length && <p className="py-3 text-sm text-muted-foreground">Aucune viande ne correspond à votre recherche.</p>}
    {visible.map((group) => <div key={group.key} className="mt-3">
      <h4 className="text-sm font-medium text-muted-foreground">{group.name}</h4>
      <ul className="divide-y divide-border">{group.items.map((item) => <li key={item.id} className="flex min-h-12 items-center justify-between gap-3 py-1">
        <label htmlFor={`meat-stock-${productId ?? "all"}-${group.key}-${item.id}`} className={`min-w-0 break-words ${item.is_available ? "" : "text-muted-foreground line-through"}`}>{item.name}</label>
        <span className="flex shrink-0 items-center gap-2 text-xs">{item.is_available ? "Disponible" : "Épuisé"}<Switch id={`meat-stock-${productId ?? "all"}-${group.key}-${item.id}`} checked={item.is_available} disabled={busy !== null || isLoading} onCheckedChange={(available) => void toggle(item, available, group.inlineProductId)} aria-label={`${item.name} — ${productName ?? group.name} disponible`} /></span>
      </li>)}</ul>
    </div>)}
  </section>;
}