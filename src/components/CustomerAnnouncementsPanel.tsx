import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Loader2, Mail, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CUSTOMER_ANNOUNCEMENT_SCOPES, CUSTOMER_ANNOUNCEMENT_WINDOW_DAYS, scopeLabel } from "@/lib/customer-announcements";
import {
  confirmCustomerAnnouncementWave, listCustomerAnnouncements, publishCustomerAnnouncement, removeCustomerAnnouncement, saveCustomerAnnouncement, sendCustomerAnnouncementWave,
  type AgencyCustomerAnnouncement, type CustomerAnnouncementRestaurant,
} from "@/lib/customer-announcements.functions";

type Draft = { id?: string; title: string; body: string; requiredFeature: string | null };
type Target = { a: AgencyCustomerAnnouncement; r: CustomerAnnouncementRestaurant };
const day = (s: string) => new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
const WAVE_SIZES = [100, 200, 300] as const;
const selectClass = "min-h-12 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

/** Console agence : brouillons clients, publication du bandeau, puis e-mails par vagues, restaurant par restaurant. */
export function CustomerAnnouncementsPanel() {
  const qc = useQueryClient();
  const listFn = useServerFn(listCustomerAnnouncements);
  const { data, isPending, isError, refetch } = useQuery({ queryKey: ["agency-customer-announcements"], queryFn: () => listFn() });
  const refresh = () => qc.invalidateQueries({ queryKey: ["agency-customer-announcements"] });
  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : "Action impossible");
  const saveFn = useServerFn(saveCustomerAnnouncement), publishFn = useServerFn(publishCustomerAnnouncement), removeFn = useServerFn(removeCustomerAnnouncement);
  const sendFn = useServerFn(sendCustomerAnnouncementWave), confirmFn = useServerFn(confirmCustomerAnnouncementWave);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toPublish, setToPublish] = useState<AgencyCustomerAnnouncement | null>(null);
  const [toSend, setToSend] = useState<Target | null>(null);
  const [waveSize, setWaveSize] = useState<number>(100);

  const save = useMutation({ mutationFn: (d: Draft) => saveFn({ data: d }), onSuccess: async () => { await refresh(); setDraft(null); toast.success("Brouillon enregistré"); }, onError: fail });
  const publish = useMutation({ mutationFn: (id: string) => publishFn({ data: { id } }), onSuccess: async () => { await refresh(); setToPublish(null); toast.success("Bandeau publié sur le site de commande. Aucun e-mail envoyé."); }, onError: async (e) => { await refresh(); fail(e); } });
  const remove = useMutation({ mutationFn: (id: string) => removeFn({ data: { id } }), onSuccess: refresh, onError: fail });
  const send = useMutation({
    mutationFn: (t: Target) => sendFn({ data: { id: t.a.id, restaurantId: t.r.id, waveSize } }),
    onSuccess: async (r) => { await refresh(); setToSend(null); toast.success(r.sent ? `${r.sent} e-mail(s) envoyé(s) — ${r.remaining} restant(s)` : "Tous les clients consentants ont déjà reçu cette annonce."); },
    onError: async (e) => { await refresh(); setToSend(null); fail(e); },
  });
  const confirm = useMutation({ mutationFn: (t: Target) => confirmFn({ data: { id: t.a.id, restaurantId: t.r.id } }), onSuccess: async () => { await refresh(); toast.success("Vague comptée comme envoyée"); }, onError: fail });

  if (isPending) return <div className="space-y-4" aria-busy="true" aria-label="Chargement des annonces clients">{[0, 1].map((i) => <div key={i} className="h-32 animate-pulse rounded-2xl bg-muted" />)}</div>;
  if (isError || !data) return <div role="alert" className="space-y-3 rounded-xl border border-destructive/40 p-6"><p>Les annonces clients n'ont pas pu être chargées.</p><Button variant="outline" className="min-h-12" onClick={() => refetch()}>Réessayer</Button></div>;

  const drafts = data.announcements.filter((a) => a.status === "draft");
  const published = data.announcements.filter((a) => a.status !== "draft");
  const concerned = (a: { requiredFeature: string | null }) => data.restaurants.filter((r) => !a.requiredFeature || r.scopes.includes(a.requiredFeature));
  const valid = !!draft && draft.title.trim().length >= 3 && draft.body.trim().length >= 10;

  return (
    <div className="space-y-10">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
        <p className="max-w-2xl text-muted-foreground">Kaito dépose un brouillon client seulement quand une évolution concerne les clients. Publier affiche le bandeau sur le site de commande ; les e-mails partent ensuite restaurant par restaurant, à votre demande, uniquement aux clients qui ont accepté les communications.</p>
        <Button className="min-h-12" onClick={() => setDraft({ title: "", body: "", requiredFeature: null })}><Plus />Nouvelle annonce client</Button>
      </div>

      <section aria-labelledby="clients-brouillons" className="space-y-4">
        <h2 id="clients-brouillons" className="font-display text-xl font-semibold">À valider <span className="text-muted-foreground">({drafts.length})</span></h2>
        {drafts.length === 0 ? <p className="rounded-xl border border-dashed border-border p-6 text-muted-foreground">Aucun brouillon client en attente.</p> : (
          <ul className="space-y-4">
            {drafts.map((a) => (
              <li key={a.id} className="space-y-4 rounded-2xl border border-border bg-card p-5">
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">Brouillon du {day(a.createdAt)} · {scopeLabel(a.requiredFeature)} ({concerned(a).length})</p>
                  <h3 className="font-display text-lg font-semibold">{a.title}</h3>
                  <p className="whitespace-pre-line text-sm">{a.body}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button className="min-h-12" onClick={() => setToPublish(a)}><Send />Publier le bandeau</Button>
                  <Button variant="outline" className="min-h-12" onClick={() => setDraft({ id: a.id, title: a.title, body: a.body, requiredFeature: a.requiredFeature })}><Pencil />Modifier</Button>
                  <Button variant="ghost" className="min-h-12 text-destructive" disabled={remove.isPending} onClick={() => { if (window.confirm("Jeter ce brouillon ? Il ne sera jamais diffusé.")) remove.mutate(a.id); }}><Trash2 />Jeter</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="clients-publiees" className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <h2 id="clients-publiees" className="font-display text-xl font-semibold">Publiées</h2>
          <div className="grid gap-1.5"><Label htmlFor="wave-size">Taille d'une vague d'e-mails</Label>
            <select id="wave-size" className={selectClass} value={waveSize} onChange={(e) => setWaveSize(Number(e.target.value))}>{WAVE_SIZES.map((n) => <option key={n} value={n}>{n} e-mails</option>)}</select>
          </div>
        </div>
        {published.length === 0 ? <p className="rounded-xl border border-dashed border-border p-6 text-muted-foreground">Aucune annonce client publiée pour l'instant.</p> : (
          <ul className="space-y-4">
            {published.map((a) => {
              const total = a.waves.reduce((s, w) => s + w.sent, 0);
              return (
                <li key={a.id} className="rounded-2xl border border-border bg-card p-5">
                  <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs text-muted-foreground">{a.publishedAt ? `Publiée le ${day(a.publishedAt)}` : ""} · {scopeLabel(a.requiredFeature)}{a.status === "archived" ? " · retirée du site" : ""}</p>
                      <h3 className="font-display text-lg font-semibold">{a.title}</h3>
                      <p className="whitespace-pre-line text-sm text-muted-foreground">{a.body}</p>
                    </div>
                    <p className="font-display text-2xl font-semibold tabular-nums">{total}<span className="text-base font-normal text-muted-foreground"> e-mail(s) envoyé(s)</span></p>
                  </div>
                  <details className="mt-4 border-t border-border pt-3">
                    <summary className="cursor-pointer py-2 text-sm font-semibold">E-mails par restaurant</summary>
                    {a.status === "archived" ? <p className="mt-2 text-sm text-muted-foreground">Annonce retirée : plus aucun e-mail ne peut partir.</p> : (
                      <ul className="mt-2 divide-y divide-border">
                        {concerned(a).map((r) => {
                          const w = a.waves.find((x) => x.restaurantId === r.id);
                          const sent = w?.sent ?? 0;
                          return (
                            <li key={r.id} className="grid gap-2 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                              <div className="min-w-0">
                                <p className="truncate font-medium">{r.name}{r.city ? <span className="font-normal text-muted-foreground"> · {r.city}</span> : null}</p>
                                <p className="text-muted-foreground">{r.consenting === 0 ? "Aucun client n'a accepté les communications." : `${sent} envoyé(s) · ${r.consenting} client(s) consentant(s)`}</p>
                                {w?.state === "uncertain" && <p className="mt-1 flex items-start gap-1.5 text-destructive"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />La dernière vague ({w.pending} e-mails) est peut-être partie. Vérifiez-la dans Brevo avant de continuer.</p>}
                                {w?.state === "idle" && w.error && <p className="mt-1 text-destructive">Dernier essai : {w.error}</p>}
                              </div>
                              {w?.state === "uncertain"
                                ? <Button variant="outline" className="min-h-12" disabled={confirm.isPending} onClick={() => { if (window.confirm("Compter cette vague comme envoyée ? Ces clients ne recevront plus cette annonce.")) confirm.mutate({ a, r }); }}>Compter comme envoyée</Button>
                                : <Button variant="outline" className="min-h-12" disabled={r.consenting === 0 || w?.state === "sending" || send.isPending} onClick={() => setToSend({ a, r })}><Mail />{w?.state === "sending" ? "Envoi en cours…" : sent ? "Vague suivante" : "Envoyer une vague"}</Button>}
                            </li>
                          );
                        })}
                        {concerned(a).length === 0 && <li className="py-3 text-sm text-muted-foreground">Aucun restaurant en ligne n'est concerné.</li>}
                      </ul>
                    )}
                    {a.status === "published" && <Button variant="ghost" className="mt-3 min-h-12 text-destructive" disabled={remove.isPending} onClick={() => { if (window.confirm("Retirer cette annonce ? Le bandeau disparaît du site et plus aucun e-mail ne pourra partir.")) remove.mutate(a.id); }}>Retirer du site</Button>}
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <Dialog open={!!draft} onOpenChange={(o) => { if (!o) setDraft(null); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader><DialogTitle>{draft?.id ? "Modifier le brouillon client" : "Nouvelle annonce client"}</DialogTitle><DialogDescription>Deux ou trois phrases, sans jargon : ce qui change pour le client et ce qu'il y gagne.</DialogDescription></DialogHeader>
          {draft && (
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate(draft); }}>
              <div className="grid gap-1.5"><Label htmlFor="ca-title">Titre (objet de l'e-mail)</Label><Input id="ca-title" className="min-h-12" maxLength={90} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></div>
              <div className="grid gap-1.5"><Label htmlFor="ca-body">Message</Label><Textarea id="ca-body" rows={5} maxLength={600} value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} /></div>
              <div className="grid gap-1.5"><Label htmlFor="ca-scope">Restaurants concernés</Label>
                <select id="ca-scope" className={selectClass} value={draft.requiredFeature ?? ""} onChange={(e) => setDraft({ ...draft, requiredFeature: e.target.value || null })}>
                  <option value="">Tous les restaurants</option>
                  {CUSTOMER_ANNOUNCEMENT_SCOPES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </select>
              </div>
              <DialogFooter><Button type="submit" className="min-h-12" disabled={!valid || save.isPending}>{save.isPending && <Loader2 className="animate-spin" />}Enregistrer le brouillon</Button></DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toPublish} onOpenChange={(o) => { if (!o && !publish.isPending) setToPublish(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Publier « {toPublish?.title} » ?</AlertDialogTitle>
            <AlertDialogDescription>Le bandeau s'affichera pendant {CUSTOMER_ANNOUNCEMENT_WINDOW_DAYS} jours sur le site de commande de {toPublish ? concerned(toPublish).length : 0} restaurant(s). Aucun e-mail ne part à cette étape. Une annonce publiée ne se modifie plus.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-12" disabled={publish.isPending}>Annuler</AlertDialogCancel>
            <Button className="min-h-12" disabled={publish.isPending} onClick={() => toPublish && publish.mutate(toPublish.id)}>{publish.isPending ? <Loader2 className="animate-spin" /> : <Send />}Publier le bandeau</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!toSend} onOpenChange={(o) => { if (!o && !send.isPending) setToSend(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Envoyer aux clients de {toSend?.r.name} ?</AlertDialogTitle>
            <AlertDialogDescription>Jusqu'à {waveSize} e-mails « {toSend?.a.title} » partiront au nom de {toSend?.r.name}, uniquement aux clients qui ont accepté les communications et qui n'ont pas encore reçu cette annonce. Un envoi ne s'annule pas.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-12" disabled={send.isPending}>Annuler</AlertDialogCancel>
            <Button className="min-h-12" disabled={send.isPending} onClick={() => toSend && send.mutate(toSend)}>{send.isPending ? <Loader2 className="animate-spin" /> : <Mail />}Envoyer cette vague</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
