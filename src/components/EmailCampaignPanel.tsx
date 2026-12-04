import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Send } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { sendCampaign } from "@/lib/campaign.functions";
import { waveSizeSchema } from "@/lib/campaign-waves";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export type CampaignCustomer = { id: string; name: string | null; email: string | null };
export type CampaignDraft = { offerId: string; subject: string; body: string; ctaUrl: string; ctaLabel: string };

/** Envoi Brevo partagé : ciblage du fichier Clients ou offre composée dans la console agence. */
export function EmailCampaignPanel({ restaurantId, targets, draft, onContentChange }: { restaurantId: string; targets: CampaignCustomer[]; draft?: CampaignDraft | undefined; onContentChange?: ((content: { subject: string; body: string }) => void) | undefined }) {
  const send = useServerFn(sendCampaign);
  const [subject, setSubject] = useState(draft?.subject ?? "");
  const [body, setBody] = useState(draft?.body ?? "");
  const [ctaUrl, setCtaUrl] = useState(draft?.ctaUrl ?? "");
  const [ctaLabel, setCtaLabel] = useState(draft?.ctaLabel ?? "Commander");
  const [test, setTest] = useState("");
  const [busy, setBusy] = useState(false);
  const [waveSize, setWaveSize] = useState(100);
  const [campaignId, setCampaignId] = useState<string | null>(null);
  const attemptId = useRef<string | null>(null);
  useEffect(() => {
    if (!draft) return;
    setSubject(draft.subject); setBody(draft.body); setCtaUrl(draft.ctaUrl); setCtaLabel(draft.ctaLabel);
    setCampaignId(null); attemptId.current = null;
  }, [draft?.offerId, draft?.subject, draft?.body, draft?.ctaUrl, draft?.ctaLabel]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: allWaves, refetch: refetchWaves } = useQuery({
    queryKey: ["campaign-waves", restaurantId],
    queryFn: async () => {
      const { data, error } = await supabase.from("restaurant_campaign_waves").select("id, payload, sent, remaining_ids, state, error, created_at")
        .eq("restaurant_id", restaurantId).order("created_at", { ascending: false }).limit(20);
      if (error) throw error;
      return data ?? [];
    },
  });
  const waves = draft ? allWaves?.filter((w) => (w.payload as Record<string, unknown>)["offerId"] === draft.offerId) : allWaves;
  const current = waves?.find((w) => w.id === campaignId);
  const remaining = current?.remaining_ids.length ?? targets.length;
  const nextCount = Math.min(waveSize, remaining);
  const waveValid = waveSizeSchema.safeParse(waveSize).success;
  const blocked = current && current.state !== "idle";
  const { data: history, refetch } = useQuery({
    queryKey: ["campaigns", restaurantId],
    queryFn: async () => (await supabase.from("restaurant_campaigns").select("id, subject, recipients, status, error, created_at").eq("restaurant_id", restaurantId).order("created_at", { ascending: false }).limit(20)).data ?? [],
  });
  const go = async (testEmail?: string) => {
    if (busy || !waveValid || (!testEmail && blocked)) return;
    if (!testEmail && !confirm(`Envoyer une vague de ${nextCount} e-mail(s) maximum pour « ${subject} » ? Les vagues suivantes attendront votre validation.`)) return;
    setBusy(true);
    try {
      const id = campaignId ?? attemptId.current ?? crypto.randomUUID();
      if (!testEmail) { attemptId.current = id; setCampaignId(id); }
      const res = await send({ data: { restaurantId, campaignId: id, waveSize, customerIds: testEmail ? [targets[0]?.id ?? restaurantId] : (current?.remaining_ids.length ? current.remaining_ids : targets.map((c) => c.id)), subject, body, ctaUrl: ctaUrl || "", ctaLabel, origin: window.location.origin, ...(draft ? { offerId: draft.offerId } : {}), ...(testEmail ? { testEmail } : {}) } });
      if (res.test) toast.success(`Email de test envoyé à ${testEmail}`);
      else { toast.success(`${res.sent} e-mail(s) transmis à Brevo pour cette vague`); refetch(); }
    } catch (e) { toast.error((e as Error).message); } finally { await refetchWaves(); setBusy(false); }
  };
  const ready = subject.trim().length >= 3 && body.trim().length >= 5;
  return (
    <section className="space-y-3 rounded-lg border border-border bg-card p-4" aria-label="Envoi de la campagne email">
      <h2 className="text-2xl">Envoi de la campagne (Brevo)</h2>
      <p className="text-sm text-muted-foreground">Destinataires : les <b>{targets.length}</b> client(s) consentant(s) avec email{!draft ? " correspondant au ciblage du fichier clients" : " de ce restaurant"}. Un lien de désabonnement est ajouté automatiquement.</p>
      <Input disabled={busy || !!campaignId} placeholder="Objet — ex. -15 % exclusif sur votre commande en ligne" value={subject} onChange={(e) => { setSubject(e.target.value); onContentChange?.({ subject: e.target.value, body }); }} maxLength={150} aria-label="Objet de la campagne" />
      <Textarea disabled={busy || !!campaignId} placeholder="Votre message…" rows={5} value={body} onChange={(e) => { setBody(e.target.value); onContentChange?.({ subject, body: e.target.value }); }} maxLength={5000} aria-label="Message de la campagne" />
      {draft ? <div className="rounded-md bg-muted p-3 text-xs"><span className="font-semibold">Lien du bouton, sans code à saisir : </span><span className="break-all">{ctaUrl}</span></div> : <div className="grid gap-2 sm:grid-cols-2">
        <Input disabled={busy || !!campaignId} placeholder="Lien du bouton (ex. adresse de votre page de commande)" value={ctaUrl} onChange={(e) => setCtaUrl(e.target.value)} />
        <Input disabled={busy || !!campaignId} placeholder="Texte du bouton" value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} maxLength={40} />
      </div>}
      <div className="flex flex-wrap items-end gap-4">
        <label className="space-y-1 text-sm font-medium">E-mails par vague (100 à 300)
          <Input className="w-32" aria-label="E-mails par vague" type="number" min={100} max={300} step={1} value={waveSize} disabled={busy} onChange={(e) => setWaveSize(Number(e.target.value))} />
        </label>
        <p className="text-sm tabular-nums"><b>{current?.sent ?? 0}</b> transmis à Brevo · <b>{remaining}</b> restant(s)</p>
        {campaignId && <Button variant="ghost" disabled={busy} onClick={() => { setCampaignId(null); attemptId.current = null; }}>Nouvelle campagne</Button>}
      </div>
      {!waveValid && <p className="text-sm text-destructive">Choisissez un nombre entier entre 100 et 300.</p>}
      {current?.error && <p role="alert" className="break-words text-sm text-destructive">{current.error}</p>}
      {current && (current.state === "uncertain" || current.state === "sending") && <p role="alert" className="text-sm text-destructive">Vague en cours ou à vérifier dans Brevo : nouvel envoi bloqué pour éviter les doublons.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Input className="max-w-xs" type="email" placeholder="Votre email pour un test" value={test} onChange={(e) => setTest(e.target.value)} aria-label="Votre email pour un test" />
        <Button variant="secondary" disabled={busy || !ready || !test.includes("@")} onClick={() => go(test)}>Envoyer un test</Button>
        <Button className="min-h-12 w-full sm:ml-auto sm:w-auto" disabled={busy || !ready || !waveValid || !remaining || !!blocked} onClick={() => go()}><Send />{busy ? "Envoi…" : `Envoyer la vague · ${nextCount} maximum`}</Button>
      </div>
      {!!waves?.length && <div className="space-y-2 text-sm">
        <p className="font-semibold">Campagnes par vagues</p>
        {waves.map((w) => {
          const payload = w.payload as Record<string, unknown>;
          return <div key={w.id} className="flex flex-wrap items-center gap-2 border-t border-border py-2">
            <span className="min-w-0 flex-1 break-words">{String(payload["subject"] ?? "Campagne")} · {w.sent} transmis · {w.remaining_ids.length} restant(s) · {w.state === "done" ? "Terminée" : w.state === "idle" ? "En pause" : "À vérifier"}</span>
            <Button variant="secondary" size="sm" disabled={busy || w.id === campaignId} onClick={() => {
              setCampaignId(w.id); attemptId.current = w.id;
              setSubject(String(payload["subject"] ?? "")); setBody(String(payload["body"] ?? ""));
              setCtaUrl(String(payload["ctaUrl"] ?? "")); setCtaLabel(String(payload["ctaLabel"] ?? ""));
              onContentChange?.({ subject: String(payload["subject"] ?? ""), body: String(payload["body"] ?? "") });
            }}>{w.state === "idle" ? "Reprendre" : "Consulter"}</Button>
          </div>;
        })}
      </div>}
      {!!history?.length && <div className="text-sm"><p className="font-semibold">Historique</p>
        {history.map((h) => <p key={h.id} className="border-t border-border py-1">{new Date(h.created_at).toLocaleString("fr-FR")} · {h.subject} · {h.recipients} destinataire(s) · {h.status === "sent" ? "Envoyée" : h.status === "partial" ? "Partielle" : "Échec"}{h.error ? ` — ${h.error}` : ""}</p>)}
      </div>}
    </section>
  );
}
