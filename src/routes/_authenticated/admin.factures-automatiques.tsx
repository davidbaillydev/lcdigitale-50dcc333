import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Check, ExternalLink, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Crumbs } from "@/components/Crumbs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ThemeToggle } from "@/lib/theme";
import { getInvoiceAgent, resolveInvoiceAgentMessage, runInvoiceAgentNow, saveInvoiceAgentMailbox, setInvoiceAgentEnabled, type AgentMessage } from "@/lib/invoice-agent.functions";

const options = queryOptions({ queryKey: ["invoice-agent"], queryFn: () => getInvoiceAgent() });

export const Route = createFileRoute("/_authenticated/admin/factures-automatiques")({
  head: () => ({ meta: [
    { title: "Factures automatiques — LC Digitale" },
    { name: "description", content: "Réponse automatique aux demandes de facture reçues par e-mail : marche/arrêt, boîtes surveillées, historique et cas en attente." },
    { property: "og:title", content: "Factures automatiques — LC Digitale" },
    { property: "og:description", content: "L'agent répond aux demandes de facture et vous signale les cas à reprendre." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(options),
  errorComponent: ({ error }) => <main className="p-6" role="alert">Chargement impossible : {error instanceof Error ? error.message : "réessayez."}</main>,
  notFoundComponent: () => <main className="p-6">Page introuvable.</main>,
  component: Page,
});

const moment = (s: string | null) => s ? new Date(s).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const GENERAL = "general";
const STATUS: Record<string, string> = { replied: "Répondu", duplicate: "Doublon ignoré", resolved: "Repris à la main", pending: "À reprendre", uncertain: "Envoi à vérifier", processing: "Traitement interrompu : à lire", replying: "Envoi interrompu : vérifiez les messages envoyés" };

function Page() {
  const { data } = useSuspenseQuery(options);
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["invoice-agent"] });
  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "Action impossible");
  const toggleFn = useServerFn(setInvoiceAgentEnabled), boxFn = useServerFn(saveInvoiceAgentMailbox), resolveFn = useServerFn(resolveInvoiceAgentMessage), runFn = useServerFn(runInvoiceAgentNow);
  const toggle = useMutation({ mutationFn: (enabled: boolean) => toggleFn({ data: { enabled } }), onSuccess: async (r) => { await refresh(); toast.success(r.enabled ? "Agent allumé : il traite les messages reçus à partir de maintenant" : "Agent arrêté"); }, onError: fail });
  const box = useMutation({ mutationFn: (b: { address: string; restaurantId: string | null; remove?: boolean }) => boxFn({ data: b }), onSuccess: async () => { await refresh(); setAddress(""); setRestaurant(GENERAL); }, onError: fail });
  const resolve = useMutation({ mutationFn: (id: string) => resolveFn({ data: { id } }), onSuccess: refresh, onError: fail });
  const run = useMutation({
    mutationFn: () => runFn(),
    onSuccess: async (r) => {
      await refresh();
      if (r.skipped === "disabled") toast.info("L'agent est arrêté : allumez-le pour lancer une vérification.");
      else if (r.skipped === "not_connected") toast.warning("La boîte mail n'est pas reliée à l'application.");
      else if (r.error) toast.error(`Vérification interrompue : ${r.error}`);
      else toast.success(`${r.seen} message(s) lus · ${r.replied} réponse(s) · ${r.pending} à reprendre`);
    },
    onError: fail,
  });
  const [address, setAddress] = useState("");
  const [restaurant, setRestaurant] = useState(GENERAL);
  const name = (id: string | null) => data.restaurants.find((r) => r.id === id)?.name ?? "Toutes les demandes";

  return (
    <main className="mx-auto max-w-5xl space-y-10 px-4 py-6">
      <div className="flex items-center gap-3"><Crumbs page="Factures automatiques" /><span className="mr-auto" /><ThemeToggle /></div>
      <header className="space-y-2">
        <h1 className="font-display text-3xl font-semibold">Factures automatiques</h1>
        <p className="max-w-2xl text-muted-foreground">Quand un client demande sa facture par e-mail, l'agent retrouve la commande et lui répond avec le lien. Il se tait et vous signale les réclamations, les remboursements et les commandes introuvables.</p>
      </header>

      <section aria-labelledby="etat" className="grid gap-4 rounded-2xl border border-border bg-card p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <div className="min-w-0 space-y-1">
          <h2 id="etat" className="font-display text-xl font-semibold">{data.enabled ? "Agent allumé" : "Agent arrêté"}</h2>
          <p className="text-sm text-muted-foreground">
            {!data.connected ? "La boîte contact@lcdigitale.fr n'est pas encore reliée à l'application : l'agent ne peut pas démarrer."
              : data.enabled ? `Allumé le ${moment(data.since)}. Dernier passage : ${moment(data.lastRunAt)}${data.lastRun?.error ? ` — interrompu (${data.lastRun.error})` : ""}.`
              : "Aucun message n'est lu ni envoyé. À l'allumage, seuls les messages reçus ensuite sont traités."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" className="min-h-12" disabled={run.isPending || !data.enabled} onClick={() => run.mutate()}>{run.isPending ? <Loader2 className="animate-spin" /> : <RefreshCw />}Vérifier maintenant</Button>
          <div className="flex min-h-12 items-center gap-2">
            <Switch id="agent-switch" checked={data.enabled} disabled={toggle.isPending || (!data.connected && !data.enabled)} onCheckedChange={(v) => toggle.mutate(v)} />
            <Label htmlFor="agent-switch">{data.enabled ? "En marche" : "À l'arrêt"}</Label>
          </div>
        </div>
      </section>

      <section aria-labelledby="attente" className="space-y-4">
        <h2 id="attente" className="font-display text-xl font-semibold">À reprendre <span className="text-muted-foreground">({data.pending.length})</span></h2>
        {data.pending.length === 0 ? <p className="rounded-xl border border-dashed border-border p-6 text-muted-foreground">Aucun cas en attente. Les messages signalés ici portent aussi une étoile dans la boîte mail.</p> : (
          <ul className="space-y-3">
            {data.pending.map((m) => (
              <li key={m.id} className="space-y-3 rounded-2xl border border-border bg-card p-5">
                <Message m={m} restaurant={m.restaurantId ? name(m.restaurantId) : null} />
                <p className="rounded-lg bg-muted px-3 py-2 text-sm font-medium">{m.reason || STATUS[m.status]}</p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild className="min-h-12"><a href={`https://mail.google.com/mail/u/0/#all/${m.threadId}`} target="_blank" rel="noopener noreferrer"><ExternalLink />Ouvrir le message</a></Button>
                  <Button variant="secondary" className="min-h-12" disabled={resolve.isPending} onClick={() => resolve.mutate(m.id)}><Check />Marquer comme traité</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="boites" className="space-y-4">
        <div className="space-y-1">
          <h2 id="boites" className="font-display text-xl font-semibold">Boîtes surveillées</h2>
          <p className="text-sm text-muted-foreground">Seuls les messages adressés à ces adresses sont lus. Rattachez l'adresse d'un restaurant à sa fiche pour que l'agent cherche directement dans ses commandes.</p>
        </div>
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {data.mailboxes.map((b) => (
            <li key={b.address} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-5 py-3">
              <div className="min-w-0"><p className="truncate font-medium">{b.address}</p><p className="truncate text-sm text-muted-foreground">{name(b.restaurantId)}</p></div>
              <Button variant="ghost" size="icon" className="h-12 w-12 shrink-0" aria-label={`Ne plus surveiller ${b.address}`} disabled={box.isPending} onClick={() => box.mutate({ address: b.address, restaurantId: b.restaurantId, remove: true })}><Trash2 /></Button>
            </li>
          ))}
          {data.mailboxes.length === 0 && <li className="px-5 py-4 text-muted-foreground">Aucune boîte surveillée : l'agent ne lit rien.</li>}
        </ul>
        <form className="grid gap-3 rounded-2xl border border-border bg-card p-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end" onSubmit={(e) => { e.preventDefault(); box.mutate({ address, restaurantId: restaurant === GENERAL ? null : restaurant }); }}>
          <div className="space-y-1.5"><Label htmlFor="box-address">Adresse e-mail</Label><Input id="box-address" type="email" required className="min-h-12" placeholder="restaurant@lcdigitale.fr" value={address} onChange={(e) => setAddress(e.target.value)} /></div>
          <div className="space-y-1.5">
            <Label htmlFor="box-restaurant">Restaurant</Label>
            <Select value={restaurant} onValueChange={setRestaurant}>
              <SelectTrigger id="box-restaurant" className="min-h-12 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={GENERAL}>Toutes les demandes (boîte générale)</SelectItem>
                {data.restaurants.filter((r) => r.active).map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" className="min-h-12" disabled={box.isPending || !address}>{box.isPending ? <Loader2 className="animate-spin" /> : <Plus />}Surveiller</Button>
        </form>
      </section>

      <section aria-labelledby="historique" className="space-y-4">
        <h2 id="historique" className="font-display text-xl font-semibold">Historique <span className="text-muted-foreground">({data.history.length})</span></h2>
        {data.history.length === 0 ? <p className="rounded-xl border border-dashed border-border p-6 text-muted-foreground">Aucune réponse envoyée pour l'instant.</p> : (
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
            {data.history.map((m) => (
              <li key={m.id} className="grid gap-1 px-5 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-4">
                <div className="min-w-0">
                  <p className="truncate font-medium">{m.fromName || m.fromEmail} <span className="font-normal text-muted-foreground">· {m.subject || "Sans objet"}</span></p>
                  <p className="truncate text-sm text-muted-foreground">{m.restaurantId ? `${name(m.restaurantId)} · ` : ""}{m.orders > 1 ? `${m.orders} factures` : m.orders === 1 ? "1 facture" : ""}{m.reason ? ` · ${m.reason}` : ""}</p>
                </div>
                <p className="text-sm sm:text-right"><span className="font-semibold">{STATUS[m.status] ?? m.status}</span><br /><span className="text-muted-foreground">{moment(m.repliedAt ?? m.createdAt)}</span></p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

function Message({ m, restaurant }: { m: AgentMessage; restaurant: string | null }) {
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-xs text-muted-foreground">Reçu le {moment(m.receivedAt)} sur {m.mailbox}{restaurant ? ` · ${restaurant}` : ""}</p>
      <h3 className="truncate font-display text-lg font-semibold">{m.subject || "Sans objet"}</h3>
      <p className="truncate text-sm">{m.fromName ? `${m.fromName} · ` : ""}{m.fromEmail}</p>
      {m.snippet && <p className="line-clamp-3 whitespace-pre-line text-sm text-muted-foreground">{m.snippet}</p>}
    </div>
  );
}
