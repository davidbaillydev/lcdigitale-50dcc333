import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Lock, FileDown, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createPosAuditorDossier, getPosVaultStatus, syncPosVaultNow } from "@/lib/pos-fiscal.functions";

/** External WORM vault status and auditor dossier (agency only). */
export function PosVaultPanel({ restaurantId }: { restaurantId: string }) {
  const read = useServerFn(getPosVaultStatus), sync = useServerFn(syncPosVaultNow), dossier = useServerFn(createPosAuditorDossier);
  const { data, error, refetch, isLoading } = useQuery({ queryKey: ["pos-vault", restaurantId], queryFn: () => read({ data: { restaurantId } }), retry: false });
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : "Action impossible"); } finally { setBusy(false); } };
  return <section aria-labelledby="vault-title" className="space-y-3 border-y py-5">
    <h2 id="vault-title" className="flex items-center gap-2 text-2xl"><Lock className="size-5" />Coffre-fort externe</h2>
    {isLoading && <p className="text-muted-foreground">Lecture du coffre…</p>}
    {error && <p role="alert" className="text-destructive">{error instanceof Error ? error.message : "Coffre indisponible"}</p>}
    {data && !data.configured && <p className="text-sm text-muted-foreground">Coffre non relié : ajoutez les accès Scaleway pour que chaque archive y soit copiée et verrouillée 6 ans.</p>}
    {data?.configured && <>
      <p className="text-sm text-muted-foreground">Scaleway {data.region} · {data.bucket} · verrouillage COMPLIANCE 6 ans, aucune suppression possible.</p>
      <p className="text-lg"><span className="font-semibold tabular-nums">{data.vaulted}</span> / {data.total} archives copiées{data.lastSync && <span className="text-sm text-muted-foreground"> · dernière le {new Date(data.lastSync).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}</span>}</p>
      <div className="flex flex-wrap gap-3">
        <Button className="min-h-12" disabled={busy || !data.vaulted} onClick={() => void run(async () => {
          const r = await dossier({ data: { restaurantId } });
          const url = URL.createObjectURL(new Blob([r.html], { type: "text/html" })); const a = document.createElement("a"); a.href = url; a.download = r.filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
          toast.success("Dossier auditeur prêt — liens valables 7 jours");
        })}><FileDown />Générer le dossier auditeur</Button>
        <Button variant="outline" className="min-h-12" disabled={busy || data.vaulted >= data.total} onClick={() => void run(async () => { const r = await sync({ data: { restaurantId } }); await refetch(); toast.success(`${r.copied} archive(s) copiée(s)${r.failed ? `, ${r.failed} en échec` : ""}`); })}><RefreshCw />Copier les archives manquantes</Button>
      </div>
    </>}
  </section>;
}
