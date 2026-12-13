import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { currentCustomerAnnouncement, customerAnnouncementSince, DISMISSED_KEY, parseDismissed } from "@/lib/customer-announcements";

/** Bandeau refermable du site de commande : seules les annonces publiées par l'agence, pour les restaurants concernés. */
export function CustomerAnnouncementBanner({ enabledFeatures }: { enabledFeatures: unknown }) {
  // Le stockage local n'est lu qu'après l'hydratation : rien n'est rendu côté serveur.
  const [dismissed, setDismissed] = useState<string[] | null>(null);
  useEffect(() => { try { setDismissed(parseDismissed(window.localStorage.getItem(DISMISSED_KEY))); } catch { setDismissed([]); } }, []);
  const { data } = useQuery({
    queryKey: ["customer-announcements"], enabled: dismissed !== null, staleTime: 15 * 60_000,
    queryFn: async () => {
      const { data: rows, error } = await supabase.from("customer_announcements").select("id, title, body, required_feature, status, published_at")
        .eq("status", "published").gte("published_at", customerAnnouncementSince()).order("published_at", { ascending: false }).limit(10);
      if (error) throw new Error(error.message);
      return rows ?? [];
    },
  });
  const a = dismissed && data ? currentCustomerAnnouncement(data, dismissed, enabledFeatures) : null;
  if (!a) return null;
  const close = () => {
    const next = [...(dismissed ?? []), a.id];
    setDismissed(next);
    try { window.localStorage.setItem(DISMISSED_KEY, JSON.stringify(next.slice(-50))); } catch { /* navigation privée : fermé pour cette visite */ }
  };
  return (
    <section aria-label="Information" className="mx-auto max-w-6xl px-4 pt-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 rounded-2xl border border-primary/30 bg-card py-2 pl-4 pr-1 sm:pl-5">
        <div className="min-w-0 py-1.5">
          <p className="break-words text-sm font-semibold">{a.title}</p>
          <p className="mt-0.5 whitespace-pre-line break-words text-sm text-muted-foreground">{a.body}</p>
        </div>
        <button type="button" onClick={close} aria-label="Fermer cette information"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
    </section>
  );
}
