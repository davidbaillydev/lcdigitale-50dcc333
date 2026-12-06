import { useState } from "react";
import { ArrowUpRight, Loader2, RefreshCw, Send, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Crumbs } from "./Crumbs";
import { RestaurantNav } from "./RestaurantGuard";
import { ThemeToggle } from "@/lib/theme";
import { currencyLabels, currencySchema, formatMoney, type Currency } from "@/lib/money";
import { kaitoChannelLabels, kaitoModeLabels, kaitoQuestions, type KaitoPeriod, type KaitoReport } from "@/lib/kaito-manager";
import { z } from "zod";

const streamEvent = z.discriminatedUnion("type", [z.object({ type: z.literal("delta"), text: z.string() }), z.object({ type: z.literal("done") }), z.object({ type: z.literal("error"), message: z.string() })]);
const dayLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
const signed = (n: number) => `${n > 0 ? "+" : ""}${n.toLocaleString("fr-FR")}`;

export function KaitoManager({ report, period, onPeriod, onCurrency, onRefresh }: {
  report: KaitoReport; period: KaitoPeriod; onPeriod: (value: KaitoPeriod) => void; onCurrency: (value: Currency) => void; onRefresh: () => void;
}) {
  const [question, setQuestion] = useState<string>(kaitoQuestions[0]);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [answerQuestion, setAnswerQuestion] = useState("");
  const money = (n: number) => formatMoney(n, report.currency);
  const current = report.current, previous = report.previous;
  async function analyze() {
    if (busy || question.trim().length < 3) return;
    setBusy(true); setError(""); setAnswer(""); setAnswerQuestion(question.trim());
    let done = false;
    try {
      const { data, error: authError } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (authError || !token) throw new Error("Votre connexion a expiré. Reconnectez-vous.");
      const response = await fetch("/api/kaito-manager", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ slug: report.restaurant.slug, period, currency: report.currency, question: question.trim() }) });
      if (!response.ok) {
        const payload: unknown = await response.json().catch(() => null);
        const parsed = z.object({ error: z.string() }).safeParse(payload);
        throw new Error(parsed.success ? parsed.data.error : "KAITO est indisponible.");
      }
      const reader = response.body?.getReader();
      if (!reader) throw new Error("La réponse n’a pas pu être reçue.");
      const decoder = new TextDecoder(); let buffer = "";
      const accept = (line: string) => {
        if (!line.trim()) return;
        const event = streamEvent.parse(JSON.parse(line));
        if (event.type === "delta") setAnswer((text) => text + event.text);
        else if (event.type === "done") done = true;
        else throw new Error(event.message);
      };
      while (true) {
        const chunk = await reader.read(); buffer += decoder.decode(chunk.value, { stream: !chunk.done });
        const lines = buffer.split("\n"); buffer = lines.pop() ?? ""; for (const line of lines) accept(line);
        if (chunk.done) break;
      }
      if (buffer.trim()) accept(buffer);
      if (!done) throw new Error("Réponse interrompue. Les crédits peuvent avoir été consommés ; aucune relance automatique.");
    } catch (e) { setError(e instanceof Error ? e.message : "Le bilan n’a pas pu être reçu."); }
    finally { setBusy(false); }
  }
  const bars = current.channels;
  const maxOrders = Math.max(1, ...bars.map((c) => c.orders));
  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-10">
      <div className="mb-5 flex items-center justify-between gap-3"><Crumbs slug={report.restaurant.slug} page="KAITO Manager" /><ThemeToggle /></div>
      <RestaurantNav slug={report.restaurant.slug} />
      <header className="mt-9 flex flex-wrap items-end justify-between gap-6 border-b border-border pb-7">
        <div className="min-w-0">
          <div className="mb-3 flex items-center gap-3 text-sm text-muted-foreground">{report.restaurant.logo && <img src={report.restaurant.logo} alt="" className="h-9 w-9 rounded-md object-contain" />}<span className="break-words">{report.restaurant.name}</span></div>
          <h1 className="text-4xl text-foreground sm:text-5xl">KAITO <span className="text-primary">Manager</span></h1>
          <p className="mt-3 text-sm text-muted-foreground">Du {dayLabel(report.window.from)} au {dayLabel(report.window.to)} · Heure de Paris</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="flex gap-1" aria-label="Période">
            {([["today", "Aujourd’hui"], ["7", "7 jours"], ["30", "30 jours"]] as const).map(([key, label]) => <Button key={key} variant={period === key ? "default" : "secondary"} aria-pressed={period === key} disabled={busy} onClick={() => onPeriod(key)} className="min-h-11 px-3">{label}</Button>)}
          </div>
          <Select value={report.currency} disabled={busy} onValueChange={(v) => { const x = currencySchema.safeParse(v); if (x.success) onCurrency(x.data); }}><SelectTrigger aria-label="Devise" className="min-h-11 w-28"><SelectValue /></SelectTrigger><SelectContent>{report.currencies.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select>
          <Button variant="outline" size="icon" className="h-11 w-11" disabled={busy} title="Actualiser les chiffres" aria-label="Actualiser les chiffres" onClick={onRefresh}><RefreshCw className="h-4 w-4" /></Button>
        </div>
      </header>

      <section aria-label="Activité" className="grid grid-cols-1 divide-y divide-border border-b border-border py-3 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {[{ label: "Commandes retenues", value: current.orders.toLocaleString("fr-FR"), change: signed(current.orders - previous.orders) + " commandes" },
          { label: "Valeur des commandes", value: money(current.value), change: signed(Math.round((current.value - previous.value) * 100) / 100) + " " + report.currency },
          { label: "Panier moyen", value: money(current.average), change: previous.orders ? money(previous.average) + " auparavant" : "Pas de référence précédente" }].map((m) => <div key={m.label} className="min-w-0 py-5 sm:px-5 first:sm:pl-0"><p className="text-sm text-muted-foreground">{m.label}</p><p className="mt-2 break-words text-3xl font-semibold tabular-nums">{m.value}</p><p className="mt-2 text-xs text-muted-foreground">{m.change}</p></div>)}
      </section>
      <p className="mt-3 text-xs text-muted-foreground">Comparaison : {dayLabel(report.window.previousFrom)} – {dayLabel(report.window.previousTo)}. Valeur des commandes ≠ encaissements.</p>

      <div className="mt-9 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="min-w-0" aria-labelledby="kaito-bilan">
          <div className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-primary" /><h2 id="kaito-bilan" className="text-2xl">Le regard de KAITO</h2></div>
          <div className="mt-5 flex flex-col items-start gap-2">{kaitoQuestions.map((q) => <Button key={q} variant={question === q ? "secondary" : "ghost"} className="h-auto min-h-11 max-w-full justify-start whitespace-normal text-left" disabled={busy} onClick={() => setQuestion(q)}><ArrowUpRight className="mr-2 h-4 w-4 shrink-0" />{q}</Button>)}</div>
          <form className="mt-5" onSubmit={(e) => { e.preventDefault(); void analyze(); }}>
            <Label htmlFor="kaito-question">Votre question sur cette activité</Label>
            <Input id="kaito-question" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={600} disabled={busy} className="mt-2 h-12" />
            <p className="mt-3 text-xs text-muted-foreground">Chaque analyse consomme des crédits IA. Aucun envoi ni modification n’est effectué.</p>
            <Button type="submit" disabled={busy || !current.orders || question.trim().length < 3} className="mt-4 min-h-12 w-full sm:w-auto">{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}{busy ? "Analyse en cours…" : "Analyser avec KAITO"}</Button>
          </form>
          {!current.orders && <p className="mt-5 border-l-2 border-border pl-4 text-sm text-muted-foreground">Aucune commande retenue pour cette période et cette devise.</p>}
          {error && <p role="alert" className="mt-5 border-l-2 border-destructive pl-4 text-sm text-destructive">{error}</p>}
          {(busy || answer) && <div className="mt-7 border-t border-border pt-5"><p className="mb-3 text-xs font-medium text-primary">{answerQuestion}</p><div aria-live="polite" aria-busy={busy} className="whitespace-pre-wrap break-words text-sm leading-7">{answer || "KAITO examine les chiffres…"}</div><p className="mt-4 text-xs text-muted-foreground">{currencyLabels[report.currency]} · {dayLabel(report.window.from)} – {dayLabel(report.window.to)} · {busy ? "Réponse en cours" : error ? "Réponse incomplète" : "Analyse consultative"}</p></div>}
        </section>

        <div className="min-w-0 space-y-9">
          <section aria-labelledby="kaito-payments"><h2 id="kaito-payments" className="text-2xl">Règlements enregistrés</h2>
            <dl className="mt-4 divide-y divide-border">{[
              ["En ligne, avec référence prestataire", current.online], ["Déclarés, notamment en caisse", current.declared], ["Remboursements enregistrés", current.refunds], ["Paiements restant à confirmer", current.pending], ["Empreintes bancaires non capturées", current.authorized],
            ].map(([label, value]) => <div key={String(label)} className="flex items-start justify-between gap-4 py-3"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="shrink-0 text-sm font-medium tabular-nums">{money(Number(value))}</dd></div>)}</dl>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">Commandes créées sur la période, y compris annulées pour les règlements. Remboursements cumulés enregistrés sur ces commandes. Aucun rapprochement ni reversement bancaire vérifié ici.</p>
          </section>
          <section aria-labelledby="kaito-channels"><h2 id="kaito-channels" className="text-2xl">Origine des commandes</h2>
            {!bars.length ? <p className="mt-4 text-sm text-muted-foreground">Aucune commande sur cette période.</p> : <div className="mt-5 space-y-4">{bars.map((b) => <div key={b.key}><div className="mb-2 flex justify-between gap-3 text-sm"><span>{kaitoChannelLabels[b.key] ?? b.key}</span><span className="tabular-nums">{b.orders} · {money(b.value)}</span></div><div className="h-2 w-full overflow-hidden rounded-sm bg-muted"><div className="h-full bg-primary" style={{ width: `${b.orders / maxOrders * 100}%` }} /></div></div>)}</div>}
            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted-foreground">{current.modes.map((m) => <span key={m.key}>{kaitoModeLabels[m.key] ?? m.key} : {m.orders}</span>)}</div>
          </section>
        </div>
      </div>

      <section className="mt-10 border-t border-border pt-7" aria-labelledby="kaito-products"><h2 id="kaito-products" className="text-2xl">Les plats les plus commandés</h2>
        {!current.products.length ? <p className="mt-4 text-sm text-muted-foreground">Aucun article exploitable sur cette période.</p> : <div className="mt-4 grid gap-x-10 md:grid-cols-2">{current.products.map((p, i) => <div key={`${p.name}-${i}`} className="flex min-w-0 items-center gap-4 border-b border-border py-4"><span className="w-6 shrink-0 text-sm text-muted-foreground">{String(i + 1).padStart(2, "0")}</span><div className="min-w-0 flex-1"><p className="break-words text-sm font-medium">{p.name}</p><p className="mt-1 text-xs text-muted-foreground">{p.quantity} articles</p></div><span className="shrink-0 text-sm tabular-nums">{money(p.value)}</span></div>)}</div>}
      </section>
      <footer className="mt-7 flex flex-wrap justify-between gap-3 pb-5 text-xs leading-5 text-muted-foreground"><p>Tests exclus · Activité hors commandes annulées, non validées et non récupérées · {report.currency}</p><p>Chiffres chargés à {new Date(report.generatedAt).toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit" })}</p></footer>
    </main>
  );
}