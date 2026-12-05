import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Gift } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { enrollLoyalty } from "@/lib/loyalty.functions";
import { cardStorageKey } from "@/lib/loyalty";
import { safeLocal } from "@/lib/safe-storage";
import { trackingAccess } from "@/lib/order-tracking-access";

/** Après commande : le client obtient sa carte fidélité (consentement explicite). */
export function LoyaltyEnroll({ orderId, slug }: { orderId: string; slug: string }) {
  const enroll = useServerFn(enrollLoyalty);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [card, setCard] = useState<string | null>(() => safeLocal.get(cardStorageKey(slug)));
  if (card) return (
    <div className="mt-6 rounded-xl border border-primary bg-primary/10 p-4 text-center">
      <p className="font-semibold">Vos points fidélité sont crédités sur votre carte une fois la commande payée.</p>
      <Button asChild className="mt-3"><Link to="/$slug/fidelite/$token" params={{ slug, token: card }}>Voir ma carte fidélité</Link></Button>
    </div>
  );
  return (
    <div className="mt-6 rounded-xl border border-primary bg-primary/10 p-4">
      <p className="flex items-center gap-2 font-semibold"><Gift className="h-5 w-5" /> Cumulez des points sur cette commande</p>
      <label className="mt-3 flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1 h-5 w-5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>J'accepte que mon numéro de téléphone serve à mon compte fidélité de ce restaurant. Je peux demander sa suppression à tout moment.</span>
      </label>
      <Button className="mt-3 h-12 w-full" disabled={!consent || busy} onClick={async () => {
        setBusy(true);
        try {
          const access = trackingAccess(orderId);
          const r = await enroll({ data: { orderId, consent: true, ...(access ? { access } : {}) } });
          safeLocal.set(cardStorageKey(slug), r.token); setCard(r.token);
          toast.success("Carte fidélité créée");
        } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); } finally { setBusy(false); }
      }}>Obtenir ma carte fidélité</Button>
    </div>
  );
}
