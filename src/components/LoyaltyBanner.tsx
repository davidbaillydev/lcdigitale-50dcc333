import { Wallet } from "lucide-react";
import { featuresOf } from "@/lib/features";

/** Shared public banner: the paid module must be explicitly enabled. */
export function LoyaltyBanner({ enabledFeatures }: { enabledFeatures: unknown }) {
  if (!featuresOf(enabledFeatures).loyalty) return null;

  return (
    <section aria-label="Fidélité LC Loyalty" className="border-y border-primary/25 bg-primary/10">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-4 sm:gap-4">
        <Wallet aria-hidden="true" className="h-6 w-6 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-primary">LC Loyalty</p>
          <p className="mt-0.5 break-words text-base font-semibold leading-snug text-foreground sm:text-lg">Gagnez des euros à chaque commande</p>
        </div>
      </div>
    </section>
  );
}