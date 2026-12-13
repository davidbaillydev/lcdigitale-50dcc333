import { useMemo } from "react";
import { ArrowUpCircle, Plus } from "lucide-react";
import { useMoney } from "@/lib/money-context";
import { useCart } from "@/lib/cart";
import { fromPrice, type MenuItem } from "@/lib/menu";
import { isItemAvailable } from "@/lib/shop";
import { useMenuClock } from "@/hooks/use-menu-clock";
import { isSimple, upsellOffer, upsellPromptEnabled, UPSELL_TITLES, type SizeUpgrade, type UpsellOffer } from "@/lib/upsell";
import { cn } from "@/lib/utils";

/** Proposition courante pour le panier, ou null si l'écran est éteint ou n'a rien à proposer. */
export function useUpsellOffer(): UpsellOffer | null {
  const now = useMenuClock();
  const { catalog, lines, restaurant } = useCart();
  const on = upsellPromptEnabled(restaurant.config);
  return useMemo(
    () => (on ? upsellOffer(catalog.categories, lines, (i) => !i.schedule || (!!now && isItemAvailable(i, now))) : null),
    [on, catalog, lines, now],
  );
}

/** Contenu de l'écran « Avant de payer » : une question, de grands boutons, un refus toujours visible. */
export function UpsellPrompt({ offer, variant, skipLabel, onPick, onUpgrade, onSkip }: {
  offer: UpsellOffer;
  variant: "kiosk" | "web";
  skipLabel: string;
  onPick: (item: MenuItem) => void;
  onUpgrade: (u: SizeUpgrade) => void;
  onSkip: () => void;
}) {
  const euro = useMoney();
  const kiosk = variant === "kiosk";
  const u = offer.upgrade;
  return (
    <div className={cn("flex min-h-0 flex-col", kiosk ? "gap-6 short:gap-3" : "gap-4")}>
      {offer.kind && (
        <ul className={cn("grid min-h-0 overflow-y-auto", kiosk ? "grid-cols-2 gap-4" : "grid-cols-1 gap-2 sm:grid-cols-2")} aria-label={UPSELL_TITLES[offer.kind]}>
          {offer.items.map((i) => {
            const simple = isSimple(i);
            return (
              <li key={i.id}>
                <button type="button" onClick={() => onPick(i)}
                  className={cn("flex h-full w-full items-center justify-between gap-3 border border-border bg-card text-left transition-colors hover:border-primary focus-visible:border-primary focus-visible:outline-hidden active:border-primary",
                    kiosk ? "min-h-28 rounded-2xl p-5 short:min-h-20 short:p-3" : "min-h-14 rounded-lg p-3")}>
                  <span className="min-w-0">
                    <span className={cn("line-clamp-2 block font-semibold", kiosk ? "text-2xl" : "text-sm")}>{i.name}</span>
                    <span className={cn("block text-primary", kiosk ? "text-xl" : "text-sm")}>{simple ? `+ ${euro(i.price)}` : `Dès ${euro(fromPrice(i) ?? i.price)}`}</span>
                  </span>
                  <span className={cn("flex shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground", kiosk ? "h-14 w-14" : "h-9 w-9")} aria-hidden>
                    <Plus className={kiosk ? "h-8 w-8" : "h-5 w-5"} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {u && (
        <button type="button" onClick={() => onUpgrade(u)}
          className={cn("flex w-full items-center gap-3 border-2 border-dashed border-primary bg-primary/10 text-left text-primary focus-visible:outline-hidden focus-visible:ring-3 focus-visible:ring-ring",
            kiosk ? "rounded-2xl p-5 text-2xl short:p-3" : "min-h-12 rounded-lg p-3 text-sm")}>
          <ArrowUpCircle className={cn("shrink-0", kiosk ? "h-10 w-10" : "h-5 w-5")} aria-hidden />
          <span className="min-w-0 font-semibold">{u.itemName} : passer à « {u.to} » pour + {euro(u.delta * u.qty)}</span>
        </button>
      )}
      <button type="button" onClick={onSkip}
        className={cn("w-full font-semibold", kiosk ? "rounded-2xl bg-accent py-7 font-display text-4xl text-accent-foreground short:py-4 short:text-3xl" : "min-h-12 rounded-lg bg-secondary px-4 text-secondary-foreground hover:bg-secondary/80")}>
        {skipLabel}
      </button>
    </div>
  );
}

/** Titre de la question posée. */
export const upsellTitle = (offer: UpsellOffer) => (offer.kind ? UPSELL_TITLES[offer.kind] : "Envie d'un format au-dessus ?");
