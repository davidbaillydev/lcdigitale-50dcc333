import { Wallet } from "lucide-react";
import { featuresOf } from "@/lib/features";
import { loyaltyProgramName } from "@/lib/loyalty";
import { useCurrency } from "@/lib/money-context";
import { currencyUnit } from "@/lib/money";

/**
 * Shared public banner: the paid module must be explicitly enabled.
 * Customer-facing wording carries the establishment's own program name — the
 * agency product name is never shown to customers.
 */
export function LoyaltyBanner({ enabledFeatures, name, label }: { enabledFeatures: unknown; name: string; label?: string | undefined }) {
  const currency = useCurrency();
  const reward = currency === "EUR" ? "euros" : currency === "XAF" || currency === "XOF" ? "francs CFA" : currencyUnit(currency);
  if (!featuresOf(enabledFeatures).loyalty) return null;
  const program = loyaltyProgramName(name, label);

  return (
    <section aria-label={program} className="mx-auto max-w-6xl px-4 py-4 sm:py-6">
      <div className="relative overflow-hidden rounded-2xl border border-primary/30 bg-primary/10">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-primary/25 via-primary/5 to-transparent"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -top-24 right-8 h-48 w-48 rounded-full bg-primary/25 blur-3xl"
        />
        <div className="relative flex items-center gap-4 px-4 py-4 sm:gap-5 sm:px-6 sm:py-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm sm:h-12 sm:w-12">
            <Wallet aria-hidden="true" className="h-5 w-5 sm:h-6 sm:w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-bold uppercase tracking-[0.2em] text-primary">
              {program}
            </p>
            <p className="mt-1 break-words font-display text-2xl leading-none tracking-wide sm:text-3xl">
              Gagnez des {reward} à chaque commande
            </p>
            <p className="mt-1.5 text-sm text-muted-foreground">
              <span className="sm:hidden">Vos points deviennent des {reward}.</span>
              <span className="hidden sm:inline">Vos points deviennent des {reward}, utilisables à la commande suivante.</span>
            </p>
          </div>
          <div aria-hidden className="hidden shrink-0 md:block">
            <div className="w-40 -rotate-3 rounded-xl border border-primary/40 bg-background/60 p-3 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="h-3.5 w-5 rounded-[3px] bg-primary/60" />
                <span className="grid grid-cols-3 gap-0.5">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <span
                      key={i}
                      className={`h-1 w-1 rounded-[1px] ${i % 2 ? "bg-primary/40" : "bg-primary/80"}`}
                    />
                  ))}
                </span>
              </div>
              <p className="mt-2.5 truncate font-display text-sm tracking-[0.14em] text-primary">{name}</p>
              <p className="truncate text-[10px] uppercase tracking-[0.18em] text-muted-foreground">carte fidélité</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
