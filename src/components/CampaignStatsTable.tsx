import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BarChart3, RefreshCw } from "lucide-react";
import { getCampaignStats } from "@/lib/campaign.functions";
import { rate } from "@/lib/campaign-stats";
import { Button } from "@/components/ui/button";

const pct = (part: number | null, whole: number | null) => { const r = part === null || whole === null ? null : rate(part, whole); return r === null ? "" : ` · ${String(r).replace(".", ",")} %`; };
const eur = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

/** Tableau de suivi : délivrés, ouvertures, clics (Brevo) et utilisations de l'offre par campagne. */
export function CampaignStatsTable({ restaurantId }: { restaurantId: string }) {
  const load = useServerFn(getCampaignStats);
  const { data, isFetching, refetch, error } = useQuery({ queryKey: ["campaign-stats", restaurantId], queryFn: () => load({ data: { restaurantId } }), staleTime: 60_000 });
  return <section className="space-y-4 rounded-xl border border-border bg-card p-5" aria-label="Suivi des campagnes">
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
      <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-wide text-primary">Suivi</p><h2 className="mt-1 flex items-center gap-2 text-2xl"><BarChart3 className="size-5 shrink-0" />Résultats des campagnes</h2></div>
      <Button variant="outline" className="min-h-11" disabled={isFetching} onClick={() => refetch()}><RefreshCw className={isFetching ? "animate-spin" : ""} />Actualiser</Button>
    </div>
    <p className="text-xs text-muted-foreground">Ouvertures et clics uniques. Les utilisations comptent les commandes réelles payées ou validées avec l’offre de la campagne, depuis son envoi.</p>
    {error && <p role="alert" className="text-sm text-destructive">{(error as Error).message}</p>}
    {data?.brevoError && <p role="status" className="rounded-md bg-muted p-3 text-sm">Statistiques Brevo momentanément indisponibles : seules les utilisations des offres sont à jour.</p>}
    {!data ? <p className="text-sm text-muted-foreground">Chargement…</p> : !data.stats.length ? <p className="text-sm text-muted-foreground">Aucune campagne envoyée pour ce restaurant.</p> :
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-left text-sm">
        <thead className="text-xs uppercase tracking-wide text-muted-foreground"><tr>
          <th className="py-2 pr-3">Campagne</th><th className="px-3">Transmis</th><th className="px-3">Délivrés</th><th className="px-3">Ouvertures</th><th className="px-3">Clics</th><th className="pl-3">Utilisations de l’offre</th>
        </tr></thead>
        <tbody>{data.stats.map((s) => <tr key={s.id} className="border-t border-border align-top">
          <td className="py-3 pr-3"><span className="block font-medium">{s.subject}</span><span className="text-xs text-muted-foreground">{new Date(s.createdAt).toLocaleDateString("fr-FR")}{s.state !== "done" ? " · en cours" : ""}</span></td>
          <td className="px-3 py-3">{s.sent}</td>
          <td className="px-3 py-3">{s.delivered ?? "—"}{pct(s.delivered, s.sent)}</td>
          <td className="px-3 py-3">{s.opens ?? "—"}{pct(s.opens, s.delivered)}</td>
          <td className="px-3 py-3">{s.clicks ?? "—"}{pct(s.clicks, s.delivered)}</td>
          <td className="py-3 pl-3">{s.offerId ? <><span className="font-semibold">{s.usage.orders} commande(s)</span>{s.usage.orders > 0 && <span className="block text-xs text-muted-foreground">{eur(s.usage.revenue)} de ventes · {eur(s.usage.discount)} de remises</span>}</> : "—"}</td>
        </tr>)}</tbody>
      </table>
      {data.stats.some((s) => s.delivered === null) && !data.brevoError && <p className="mt-2 text-xs text-muted-foreground">« — » : statistiques Brevo pas encore disponibles, ou campagne envoyée avant la mise en place du suivi.</p>}
    </div>}
  </section>;
}
