import { createFileRoute, Link } from "@tanstack/react-router";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Check, Loader2, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Crumbs } from "@/components/Crumbs";
import { CustomerAnnouncementsPanel } from "@/components/CustomerAnnouncementsPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ThemeToggle } from "@/lib/theme";
import { listAgencyAnnouncements, publishAnnouncement, removeAnnouncement, saveAnnouncement, type AgencyAnnouncement } from "@/lib/announcements.functions";

const options = queryOptions({ queryKey: ["agency-announcements"], queryFn: () => listAgencyAnnouncements() });

export const Route = createFileRoute("/_authenticated/admin/annonces")({
  head: () => ({ meta: [
    { title: "Annonces Kaito — LC Digitale" },
    { name: "description", content: "Brouillons Kaito, publication des nouveautés aux restaurants et aux clients, suivi de lecture et des envois." },
    { property: "og:title", content: "Annonces Kaito — LC Digitale" },
    { property: "og:description", content: "Validez chaque annonce avant diffusion et suivez qui l'a lue." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  validateSearch: (s: Record<string, unknown>): { vue?: "clients" } => (s["vue"] === "clients" ? { vue: "clients" } : {}),
  loader: ({ context }) => context.queryClient.ensureQueryData(options),
  errorComponent: ({ error }) => <main className="p-6" role="alert">Chargement impossible : {error instanceof Error ? error.message : "réessayez."}</main>,
  notFoundComponent: () => <main className="p-6">Page introuvable.</main>,
  component: Page,
});

type Draft = { id?: string; title: string; body: string; action: string };
const day = (s: string) => new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const moment = (s: string) => new Date(s).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Page() {
  const { data } = useSuspenseQuery(options);
  const clients = Route.useSearch().vue === "clients";
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["agency-announcements"] });
  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "Action impossible");
  const saveFn = useServerFn(saveAnnouncement), publishFn = useServerFn(publishAnnouncement), removeFn = useServerFn(removeAnnouncement);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toPublish, setToPublish] = useState<AgencyAnnouncement | null>(null);
  const [sendEmail, setSendEmail] = useState(true);
  const save = useMutation({ mutationFn: (d: Draft) => saveFn({ data: d }), onSuccess: async () => { await refresh(); setDraft(null); toast.success("Brouillon enregistré"); }, onError: fail });
  const publish = useMutation({
    mutationFn: (id: string) => publishFn({ data: { id, sendEmail } }),
    onSuccess: async (r) => {
      await refresh(); setToPublish(null);
      if (!r.email) toast.success("Annonce publiée, sans e-mail");
      else if (r.email.error) toast.warning(`Annonce publiée, e-mail non envoyé : ${r.email.error}`);
      else if (r.email.failed.length) toast.warning(`Annonce publiée ; ${r.email.failed.length} e-mail(s) en échec sur ${r.email.total}`);
      else toast.success(`Annonce publiée, ${r.email.sent} e-mail(s) envoyé(s)`);
    },
    onError: async (e) => { await refresh(); fail(e); },
  });
  const remove = useMutation({ mutationFn: (id: string) => removeFn({ data: { id } }), onSuccess: refresh, onError: fail });

  const drafts = data.announcements.filter((a) => a.status === "draft");
  const published = data.announcements.filter((a) => a.status !== "draft");
  const active = data.restaurants.filter((r) => r.active);
  const valid = !!draft && draft.title.trim().length >= 3 && draft.body.trim().length >= 10;

  return (
    <main className="mx-auto max-w-5xl space-y-10 px-4 py-6">
      <div className="flex items-center gap-3"><Crumbs page="Annonces" /><span className="mr-auto" /><ThemeToggle /></div>
      <header className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div className="space-y-2">
          <h1 className="font-display text-3xl font-semibold">Annonces Kaito</h1>
          {!clients && <p className="max-w-2xl text-muted-foreground">Kaito dépose un brouillon à chaque évolution livrée. Rien n'est montré ni envoyé aux restaurants tant que vous n'avez pas publié.</p>}
        </div>
        {!clients && <Button className="min-h-12" onClick={() => setDraft({ title: "", body: "", action: "" })}><Plus />Nouvelle annonce</Button>}
      </header>
      <nav aria-label="Destinataires des annonces" className="inline-grid grid-cols-2 gap-1 rounded-xl border border-border bg-muted p-1">
        {([["Aux restaurants", false], ["Aux clients", true]] as const).map(([label, isClients]) => (
          <Link key={label} to="/admin/annonces" search={isClients ? { vue: "clients" } : {}} aria-current={clients === isClients ? "page" : undefined}
            className={`flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${clients === isClients ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}>{label}</Link>
        ))}
      </nav>
      {clients && <CustomerAnnouncementsPanel />}

      {!clients && <><section aria-labelledby="brouillons" className="space-y-4">
        <h2 id="brouillons" className="font-display text-xl font-semibold">À valider <span className="text-muted-foreground">({drafts.length})</span></h2>
        {drafts.length === 0 ? <p className="rounded-xl border border-dashed border-border p-6 text-muted-foreground">Aucun brouillon en attente. Le prochain arrivera avec la prochaine évolution.</p> : (
          <ul className="space-y-4">
            {drafts.map((a) => (
              <li key={a.id} className="space-y-4 rounded-2xl border border-border bg-card p-5">
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">Brouillon du {day(a.createdAt)}</p>
                  <h3 className="font-display text-lg font-semibold">{a.title}</h3>
                  <p className="whitespace-pre-line text-sm">{a.body}</p>
                  <p className="whitespace-pre-line text-sm text-muted-foreground"><span className="font-semibold text-foreground">De leur côté : </span>{a.action.trim() || "Aucune action."}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button className="min-h-12" onClick={() => { setSendEmail(true); setToPublish(a); }}><Send />Publier</Button>
                  <Button variant="outline" className="min-h-12" onClick={() => setDraft({ id: a.id, title: a.title, body: a.body, action: a.action })}><Pencil />Modifier</Button>
                  <Button variant="ghost" className="min-h-12 text-destructive" disabled={remove.isPending} onClick={() => { if (window.confirm("Jeter ce brouillon ? Il ne sera jamais diffusé.")) remove.mutate(a.id); }}><Trash2 />Jeter</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="publiees" className="space-y-4">
        <h2 id="publiees" className="font-display text-xl font-semibold">Publiées</h2>
        {published.length === 0 ? <p className="rounded-xl border border-dashed border-border p-6 text-muted-foreground">Aucune annonce publiée pour l'instant.</p> : (
          <ul className="space-y-4">
            {published.map((a) => {
              const readIds = new Set(a.reads.map((r) => r.restaurantId));
              const count = active.filter((r) => readIds.has(r.id)).length;
              return (
                <li key={a.id} className="rounded-2xl border border-border bg-card p-5">
                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs text-muted-foreground">{a.publishedAt ? `Publiée le ${day(a.publishedAt)}` : ""}{a.status === "archived" ? " · retirée de l'affichage" : ""}</p>
                      <h3 className="font-display text-lg font-semibold">{a.title}</h3>
                      <p className="text-sm text-muted-foreground">
                        {a.emailReport ? (a.emailReport.error ? `E-mail non envoyé : ${a.emailReport.error}.` : `E-mail : ${a.emailReport.sent} envoyé(s) sur ${a.emailReport.total}${a.emailReport.failed.length ? ` — en échec : ${a.emailReport.failed.join(", ")}` : ""}.`) : "Publiée sans e-mail."}
                      </p>
                    </div>
                    <p className="font-display text-2xl font-semibold tabular-nums">{count}<span className="text-base font-normal text-muted-foreground"> / {active.length} ont lu</span></p>
                  </div>
                  <details className="mt-4 border-t border-border pt-3">
                    <summary className="cursor-pointer py-2 text-sm font-semibold">Voir le détail par restaurant</summary>
                    <ul className="mt-2 divide-y divide-border">
                      {data.restaurants.filter((r) => r.active || readIds.has(r.id)).map((r) => {
                        const read = a.reads.find((x) => x.restaurantId === r.id);
                        return (
                          <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5 text-sm">
                            <span className="min-w-0 truncate">{r.name}{r.city ? <span className="text-muted-foreground"> · {r.city}</span> : null}</span>
                            {read ? <span className="flex items-center gap-1.5 text-right"><Check className="h-4 w-4 shrink-0 text-primary" aria-hidden /><span>Lu le {moment(read.readAt)}{read.by ? <span className="block text-xs text-muted-foreground">{read.by}</span> : null}</span></span>
                              : <span className="rounded-full border border-border px-2.5 py-0.5 text-xs text-muted-foreground">Non lu</span>}
                          </li>
                        );
                      })}
                    </ul>
                    {a.status === "published" && <Button variant="ghost" className="mt-3 min-h-12 text-destructive" disabled={remove.isPending} onClick={() => { if (window.confirm("Retirer cette annonce ? Elle ne s'affichera plus chez les restaurants ; le suivi est conservé.")) remove.mutate(a.id); }}>Retirer de l'affichage</Button>}
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section></>}

      <Dialog open={!!draft} onOpenChange={(o) => { if (!o) setDraft(null); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader><DialogTitle>{draft?.id ? "Modifier le brouillon" : "Nouvelle annonce"}</DialogTitle><DialogDescription>Court et concret : ce qui change, ce que ça apporte, et ce que le restaurant doit faire.</DialogDescription></DialogHeader>
          {draft && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate(draft); }}>
              <div className="grid gap-1.5"><Label htmlFor="an-title">Titre</Label><Input id="an-title" className="min-h-12" maxLength={90} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></div>
              <div className="grid gap-1.5"><Label htmlFor="an-body">Ce qui change et ce que ça apporte</Label><Textarea id="an-body" rows={5} maxLength={1500} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></div>
              <div className="grid gap-1.5"><Label htmlFor="an-action">Action à faire par le restaurant</Label><Textarea id="an-action" rows={3} maxLength={600} placeholder="Laissez vide s'il n'y a rien à faire" value={draft.action} onChange={(e) => setDraft({ ...draft, action: e.target.value })} /></div>
              <DialogFooter><Button type="submit" className="min-h-12" disabled={!valid || save.isPending}>{save.isPending && <Loader2 className="animate-spin" />}Enregistrer le brouillon</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toPublish} onOpenChange={(o) => { if (!o && !publish.isPending) setToPublish(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Publier « {toPublish?.title} » ?</AlertDialogTitle>
            <AlertDialogDescription>L'annonce s'affichera chez les {active.length} restaurants en ligne : fenêtre dans l'espace restaurant, bandeau sur l'écran cuisine. Une annonce publiée ne se modifie plus.</AlertDialogDescription>
          </AlertDialogHeader>
          <label className="flex items-center gap-3 rounded-lg border border-border p-3 text-sm"><Switch checked={sendEmail} onCheckedChange={setSendEmail} /><span>Envoyer aussi l'e-mail aux gérants<span className="block text-xs text-muted-foreground">Un seul envoi, impossible à annuler.</span></span></label>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-12" disabled={publish.isPending}>Annuler</AlertDialogCancel>
            <Button className="min-h-12" disabled={publish.isPending} onClick={() => toPublish && publish.mutate(toPublish.id)}>{publish.isPending ? <Loader2 className="animate-spin" /> : <Send />}Publier maintenant</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
