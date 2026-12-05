import { POS_SOFTWARE_VERSION } from "@/lib/pos-integrity";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Download, RefreshCw, ShieldCheck, ShieldAlert, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { RestaurantGuard } from "@/components/RestaurantGuard";
import { Crumbs } from "@/components/Crumbs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { currencyOf } from "@/lib/money";
import { MoneyProvider, useMoney } from "@/lib/money-context";
import { getPosRestaurant, getPosClosures } from "@/lib/pos-register.functions";
import { getPosBackofficeSales, getPosBackofficeJet, getPosGrandTotals, getPosIntegrityStatus } from "@/lib/pos-backoffice.functions";
import { createPosFiscalArchive, downloadPosFiscalArchive } from "@/lib/pos-fiscal.functions";
import { POS_BACKOFFICE_SECTIONS, posEventLabel, type PosBackofficeSection } from "@/lib/pos-backoffice";
import { posClosuresCsv, POS_TENDER_LABELS, type ZReport, type PosTenderMethod } from "@/lib/pos-register";
import { cn } from "@/lib/utils";

const SECTION_IDS = POS_BACKOFFICE_SECTIONS.map((s) => s.id) as string[];
export const Route = createFileRoute("/_authenticated/espace/$slug/caisse_/gestion")({
  validateSearch: (search: Record<string, unknown>): { section?: PosBackofficeSection } => {
    const v = search["section"];
    return typeof v === "string" && SECTION_IDS.includes(v) ? { section: v as PosBackofficeSection } : {};
  },
  head: () => ({ meta: [
    { title: "Gestion caisse — LC Digitale" },
    { name: "description", content: "Ventes, impressions, clôtures Z, grands totaux, journal JET, archives et intégrité de la caisse comptoir." },
    { property: "og:title", content: "Gestion caisse" }, { property: "og:description", content: "Suivi et contrôle de la caisse comptoir." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  component: () => <RestaurantGuard level="manager"><Page /></RestaurantGuard>,
});

const fmt = (iso: string) => new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", dateStyle: "short", timeStyle: "medium" }).format(new Date(iso));
const today = () => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date());
function saveFile(content: string, filename: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a"); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const State = ({ error, loading, empty }: { error: unknown; loading: boolean; empty: boolean }) =>
  error ? <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-destructive">{(error as Error).message}</p>
  : loading ? <div className="space-y-2" aria-busy="true">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-muted" />)}</div>
  : empty ? <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">Aucun enregistrement pour le moment.</p> : null;

function Pager({ page, count, size, onPage }: { page: number; count: number; size: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(count / size));
  if (pages <= 1) return null;
  return <div className="flex items-center justify-between gap-2 pt-2"><Button variant="secondary" className="min-h-12" disabled={page === 0} onClick={() => onPage(page - 1)}>Précédent</Button><span className="text-sm text-muted-foreground">Page {page + 1} / {pages}</span><Button variant="secondary" className="min-h-12" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>Suivant</Button></div>;
}

function Page() {
  const { slug } = Route.useParams();
  const load = useServerFn(getPosRestaurant);
  const { data: r, error, refetch } = useQuery({ queryKey: ["pos-restaurant", slug], queryFn: () => load({ data: { slug } }) });
  if (error) return <main className="mx-auto max-w-xl space-y-4 p-6" role="alert"><h1 className="text-2xl font-semibold">Gestion caisse indisponible</h1><p className="text-muted-foreground">{error.message}</p><Button className="min-h-12" onClick={() => void refetch()}>Réessayer</Button></main>;
  if (!r) return <p className="p-6 text-muted-foreground">Chargement…</p>;
  return <MoneyProvider currency={currencyOf(r)}><Backoffice restaurantId={r.id} slug={slug} name={r.name} /></MoneyProvider>;
}

function Backoffice({ restaurantId, slug, name }: { restaurantId: string; slug: string; name: string }) {
  const { section = "ventes" } = Route.useSearch();
  const label = POS_BACKOFFICE_SECTIONS.find((s) => s.id === section)?.label ?? "";
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6">
      <Crumbs slug={slug} page="Gestion caisse" />
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0"><h1 className="truncate text-2xl font-semibold">Gestion caisse</h1><p className="truncate text-muted-foreground">{name}</p></div>
        <Button asChild variant="secondary" className="min-h-12 shrink-0"><Link to="/espace/$slug/caisse" params={{ slug }}><ArrowLeft />Caisse</Link></Button>
      </header>
      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Sections de gestion caisse" className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
          <ul className="flex gap-2 lg:flex-col">
            {POS_BACKOFFICE_SECTIONS.map((s) => <li key={s.id} className="shrink-0">
              <Link to="/espace/$slug/caisse/gestion" params={{ slug }} search={{ section: s.id }} aria-current={s.id === section ? "page" : undefined}
                className={cn("flex min-h-12 items-center rounded-lg px-4 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring", s.id === section ? "bg-primary text-primary-foreground hover:bg-primary" : "text-foreground")}>{s.label}</Link>
            </li>)}
          </ul>
        </nav>
        <section aria-labelledby="section-title" className="min-w-0 space-y-4">
          <h2 id="section-title" className="text-xl font-semibold">{label}</h2>
          {section === "ventes" && <Sales restaurantId={restaurantId} />}
          {section === "impressions" && <Events restaurantId={restaurantId} kind="prints" />}
          {section === "z" && <Closures restaurantId={restaurantId} slug={slug} />}
          {section === "totaux" && <Totals restaurantId={restaurantId} />}
          {section === "jet" && <Events restaurantId={restaurantId} kind="jet" />}
          {section === "logs" && <Events restaurantId={restaurantId} kind="logs" />}
          {section === "archives" && <Archives restaurantId={restaurantId} />}
          {section === "integrite" && <Integrity restaurantId={restaurantId} />}
          {section === "documentation" && <Documentation />}
        </section>
      </div>
    </main>
  );
}

function Sales({ restaurantId }: { restaurantId: string }) {
  const euro = useMoney(); const read = useServerFn(getPosBackofficeSales);
  const [from, setFrom] = useState(today()); const [to, setTo] = useState(today()); const [page, setPage] = useState(0);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(from) && /^\d{4}-\d{2}-\d{2}$/.test(to) && from <= to;
  const { data, error, isLoading } = useQuery({ queryKey: ["pos-bo-sales", restaurantId, from, to, page], enabled: valid, queryFn: () => read({ data: { restaurantId, from, to, page } }) });
  const active = data?.sales.filter((s) => !s.cancelled) ?? [];
  return <>
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1"><Label htmlFor="sales-from">Du</Label><Input id="sales-from" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPage(0); }} /></div>
      <div className="space-y-1"><Label htmlFor="sales-to">Au</Label><Input id="sales-to" type="date" value={to} onChange={(e) => { setTo(e.target.value); setPage(0); }} /></div>
    </div>
    {!valid && <p role="alert" className="text-sm text-destructive">La date de début doit précéder la date de fin.</p>}
    {data && data.sales.length > 0 && <p className="text-sm text-muted-foreground">{data.count} ticket(s) · page affichée : {euro(active.reduce((a, s) => a + s.total, 0))} encaissés</p>}
    <State error={error} loading={isLoading && valid} empty={!!data && data.sales.length === 0} />
    {data && data.sales.length > 0 && <ul className="divide-y rounded-lg border">
      {data.sales.map((s) => <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 p-3">
        <div className="min-w-0"><p className="font-medium">Ticket n° {s.number} {s.cancelled && <span className="ml-2 rounded bg-destructive/10 px-2 py-0.5 text-xs text-destructive">Annulé</span>}</p>
          <p className="truncate text-sm text-muted-foreground">{fmt(s.at)} · {s.lines} article(s) · {s.payments.map((p) => `${POS_TENDER_LABELS[p.method as PosTenderMethod] ?? p.method} ${euro(p.amount)}`).join(" + ") || "—"}</p>
          {s.hash && <p className="truncate font-mono text-xs text-muted-foreground">{s.hash.slice(0, 16).toUpperCase()}</p>}</div>
        <p className={cn("shrink-0 font-semibold tabular-nums", s.cancelled && "text-muted-foreground line-through")}>{euro(s.total)}</p>
      </li>)}
    </ul>}
    {data && <Pager page={page} count={data.count} size={data.pageSize} onPage={setPage} />}
  </>;
}

function Events({ restaurantId, kind }: { restaurantId: string; kind: "jet" | "logs" | "prints" }) {
  const read = useServerFn(getPosBackofficeJet); const [page, setPage] = useState(0);
  const { data, error, isLoading } = useQuery({ queryKey: ["pos-bo-jet", restaurantId, kind, page], queryFn: () => read({ data: { restaurantId, kind, page } }) });
  const intro = kind === "jet" ? "Journal des événements techniques, chaîné par empreinte SHA-256 : chaque ligne référence l’empreinte de la précédente." : kind === "logs" ? "Opérations de gestion : ouvertures, clôtures, mouvements d’espèces, annulations, configuration, archives et anomalies." : "Chaque impression de ticket ou de rapport est tracée ; les réimpressions apparaissent comme duplicatas.";
  return <>
    <p className="text-sm text-muted-foreground">{intro}</p>
    <State error={error} loading={isLoading} empty={!!data && data.events.length === 0} />
    {data && data.events.length > 0 && <ul className="divide-y rounded-lg border">
      {data.events.map((e) => {
        const d = e.details;
        return <li key={e.id} className="space-y-1 p-3">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2"><p className="min-w-0 truncate font-medium">{kind === "jet" && <span className="mr-2 font-mono text-muted-foreground">#{e.sequence}</span>}{posEventLabel(e.type)}{kind === "prints" && d["number"] != null && ` — ticket n° ${String(d["number"])}`}</p>
            {kind === "prints" ? <span className={cn("shrink-0 rounded px-2 py-0.5 text-xs", d["printed"] === false ? "bg-destructive/10 text-destructive" : "bg-muted")}>{d["printed"] === false ? "Échec" : "Envoyé"}</span> : <span className="shrink-0 text-sm text-muted-foreground">{fmt(e.at)}</span>}</div>
          <p className="truncate text-sm text-muted-foreground">{kind === "prints" && `${fmt(e.at)} · `}{e.actor}{typeof d["reason"] === "string" && ` · ${d["reason"]}`}</p>
          {kind === "jet" && <p className="truncate font-mono text-xs text-muted-foreground" title={e.hash}>{e.hash}</p>}
        </li>;
      })}
    </ul>}
    {data && <Pager page={page} count={data.count} size={data.pageSize} onPage={setPage} />}
  </>;
}

function Closures({ restaurantId, slug }: { restaurantId: string; slug: string }) {
  const euro = useMoney(); const read = useServerFn(getPosClosures);
  const { data, error, isLoading } = useQuery({ queryKey: ["pos-closures", restaurantId], queryFn: () => read({ data: { restaurantId } }) });
  return <>
    <Button variant="secondary" className="min-h-12" disabled={!data?.length} onClick={() => data && saveFile(posClosuresCsv(data), `journal-Z-${slug}.csv`, "text/csv;charset=utf-8")}><Download />Exporter CSV</Button>
    <State error={error} loading={isLoading} empty={!!data && data.length === 0} />
    {data && data.length > 0 && <ul className="divide-y rounded-lg border">
      {data.map((c) => { const z = c.z_report as ZReport; return <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 p-3">
        <div className="min-w-0"><p className="font-medium">Z n° {c.z_number}</p><p className="truncate text-sm text-muted-foreground">{fmt(c.opened_at)} → {c.closed_at ? fmt(c.closed_at) : "—"} · {z.orders} vente(s), {z.cancelled} annulée(s)</p>
          {z.cashDifference != null && z.cashDifference !== 0 && <p className="text-sm text-destructive">Écart espèces : {euro(z.cashDifference)}</p>}</div>
        <p className="shrink-0 font-semibold tabular-nums">{euro(z.total)}</p>
      </li>; })}
    </ul>}
  </>;
}

function Totals({ restaurantId }: { restaurantId: string }) {
  const euro = useMoney(); const read = useServerFn(getPosGrandTotals);
  const { data, error, isLoading } = useQuery({ queryKey: ["pos-bo-totals", restaurantId], queryFn: () => read({ data: { restaurantId } }) });
  return <>
    <State error={error} loading={isLoading} empty={false} />
    {data && <>
      <div className="rounded-lg border p-5"><p className="text-sm text-muted-foreground">Grand total perpétuel{data.since ? ` depuis le ${fmt(data.since)}` : ""}</p><p className="text-3xl font-semibold tabular-nums">{euro(data.perpetual)}</p><p className="text-sm text-muted-foreground">{data.perpetualCount} vente(s) · dernier ticket n° {data.lastReceipt}</p></div>
      <dl className="grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-4">
        {([["Aujourd’hui", data.day], ["Ce mois", data.month], ["Cette année", data.year], ["Annulations (exclues)", data.cancelled]] as const).map(([k, v]) => <div key={k} className="bg-background p-4"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="text-lg font-semibold tabular-nums">{euro(v)}</dd></div>)}
      </dl>
      <p className="text-sm text-muted-foreground">Montants TTC, calendrier de Paris. Les ventes annulées restent conservées dans le journal mais sont exclues des cumuls.</p>
    </>}
  </>;
}

function useIntegrity(restaurantId: string) {
  const read = useServerFn(getPosIntegrityStatus);
  return useQuery({ queryKey: ["pos-bo-integrity", restaurantId], queryFn: () => read({ data: { restaurantId } }), retry: false });
}

function Archives({ restaurantId }: { restaurantId: string }) {
  const { data, error, isLoading, refetch } = useIntegrity(restaurantId);
  const create = useServerFn(createPosFiscalArchive), download = useServerFn(downloadPosFiscalArchive);
  const [busy, setBusy] = useState(false);
  const run = async (archiveId?: string) => {
    setBusy(true);
    try { const f = archiveId ? await download({ data: { restaurantId, archiveId } }) : await create({ data: { restaurantId } }); saveFile(f.content, f.filename, "application/json"); toast.success(`Empreinte ${f.hash.slice(0, 16).toUpperCase()}`); if (!archiveId) void refetch(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };
  return <>
    <p className="text-sm text-muted-foreground">Archives JSON scellées SHA-256 et signées Ed25519, créées automatiquement chaque mois et chaque année, conservées en ligne et non modifiables.{data && !data.agency && " La création et le téléchargement sont réservés à l’agence."}</p>
    {data?.agency && <Button className="min-h-12" disabled={busy || !data.valid} onClick={() => run()}><Download />Créer une archive</Button>}
    <State error={error} loading={isLoading} empty={!!data && data.archives.length === 0} />
    {data && data.archives.length > 0 && <ul className="divide-y rounded-lg border">
      {data.archives.map((a) => <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3">
        <div className="min-w-0"><p className="font-medium">{a.kind === "month" ? `Mensuelle ${a.period_key}` : a.kind === "year" ? `Annuelle ${a.period_key}` : "Manuelle"} · {fmt(a.created_at)}{a.signature ? " · signée" : ""}</p><p className="truncate font-mono text-xs text-muted-foreground">{a.hash}</p></div>
        {data.agency && <Button variant="secondary" className="min-h-12 shrink-0" disabled={busy} onClick={() => run(a.id)} aria-label={`Télécharger l’archive du ${fmt(a.created_at)}`}><Download /></Button>}
      </li>)}
    </ul>}
  </>;
}

function Integrity({ restaurantId }: { restaurantId: string }) {
  const { data, error, isLoading, isFetching, refetch } = useIntegrity(restaurantId);
  const euro = useMoney();
  return <>
    <State error={error} loading={isLoading} empty={false} />
    {data && <div className={cn("space-y-2 rounded-lg border p-5", data.valid ? "border-primary/40" : "border-destructive/60")}>
      <p className="flex items-center gap-2 text-lg font-semibold">{data.valid ? <ShieldCheck className="text-primary" /> : <ShieldAlert className="text-destructive" />}{data.valid ? "Chaînes intactes" : "Anomalie détectée"}</p>
      <p className="text-sm text-muted-foreground">Vérifié le {fmt(data.checkedAt)} · {data.receipts} ticket(s) chaîné(s) · {data.corrections} ticket(s) d’annulation · {data.closures.length > 0 ? `${data.closures[0]?.sequence} clôture(s)` : "aucune clôture"} · {data.events} événement(s) JET</p>
      {data.head?.gt_perpetual != null && <p className="text-sm">Grand total perpétuel scellé : <span className="font-semibold tabular-nums">{euro(Number(data.head.gt_perpetual))}</span></p>}
      {data.head && <p className="truncate font-mono text-xs text-muted-foreground">Dernier ticket : {data.head.receipt_hash}</p>}
      {!data.valid && <p className="text-sm text-destructive">L’anomalie a été inscrite au journal. Contactez l’agence avant toute nouvelle archive.</p>}
    </div>}
    <Button variant="secondary" className="min-h-12" disabled={isFetching} onClick={() => void refetch()}><RefreshCw className={cn(isFetching && "animate-spin")} />Revérifier</Button>
    {data && data.closures.length > 0 && <section aria-labelledby="closures-title" className="space-y-2">
      <h3 id="closures-title" className="font-semibold">Clôtures automatiques (jour, mois, exercice)</h3>
      <ul className="divide-y rounded-lg border">{data.closures.map((c) => { const t = c.totals as { net?: number; salesCount?: number; correctionsCount?: number }; return <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 p-3">
        <div className="min-w-0"><p className="font-medium">N° {c.sequence} · {c.kind === "day" ? "Jour" : c.kind === "month" ? "Mois" : "Exercice"} {c.period_key}</p><p className="truncate text-xs text-muted-foreground">{t.salesCount ?? 0} vente(s) · {t.correctionsCount ?? 0} annulation(s) · GT {euro(Number(c.gt_perpetual))}</p></div>
        <span className="shrink-0 font-semibold tabular-nums">{euro(Number(t.net ?? 0))}</span>
      </li>; })}</ul>
    </section>}
    {data?.publicKey && <details className="rounded-lg border p-4 text-sm"><summary className="cursor-pointer font-medium">Clé publique de vérification des archives (Ed25519)</summary><pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-all font-mono text-xs">{data.publicKey}</pre></details>}
  </>;
}

function Documentation() {
  const rows: [string, string][] = [
    ["Tickets", "Chaque vente reçoit un numéro continu par restaurant et une empreinte SHA-256 calculée sur l’empreinte précédente et le contenu exact du ticket (articles, remises, TVA, paiements)."],
    ["Impressions", "Chaque impression est tracée ; une réimpression est enregistrée comme duplicata, sans créer de nouvelle vente."],
    ["Annulations", "Une annulation émet un ticket négatif numéroté (AN-n), chaîné SHA-256, qui référence le ticket d’origine ; celui-ci n’est jamais modifié ni supprimé."],
    ["Z de caisse", "La clôture fige le rapport (ventes, moyens de paiement, TVA, espèces comptées, écart) et ne peut plus être modifiée."],
    ["Grand total", "Le grand total perpétuel est scellé dans chaque ticket de vente et d’annulation ; des clôtures automatiques jour, mois et exercice, numérotées et chaînées, figent les cumuls chaque nuit."],
    ["JET", "Le journal des événements techniques enregistre connexions, ventes, remises, ouvertures, clôtures, espèces, annulations, configuration, archives, impressions et anomalies, chaînés par SHA-256."],
    ["Archives", "Archives mensuelles et annuelles automatiques, signées Ed25519 et scellées SHA-256, en lecture seule ; l’agence peut en créer à la demande. Conservez données et justificatifs au moins 6 ans."],
    ["Version", `Logiciel ${POS_SOFTWARE_VERSION} : racine majeure LC-CAISSE 1, versions mineures 1.x.y, inscrite sur chaque ticket et document chaîné.`],
    ["Formation", "Le mode formation (Actions de caisse) imprime des tickets F-n marqués « Mode formation — ne vaut pas ticket de caisse » : aucune vente, aucun numéro fiscal, aucun effet sur les cumuls ; début, fin et tickets sont tracés au JET."],
    ["Copie externe", "Chaque archive est aussi copiée, avec son sceau (empreinte, signature, clé publique), dans un stockage privé distinct de la base, sans écrasement possible ; le résultat de la copie est inscrit au JET."],
    ["Intégrité", "La vérification recalcule l’intégralité des chaînes ; toute anomalie est elle-même inscrite au JET."],
  ];
  return <>
    <dl className="divide-y rounded-lg border">{rows.map(([k, v]) => <div key={k} className="grid gap-1 p-4 sm:grid-cols-[160px_minmax(0,1fr)]"><dt className="font-medium">{k}</dt><dd className="text-sm text-muted-foreground">{v}</dd></div>)}</dl>
    <p role="note" className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">Ce dispositif technique n’est pas une certification NF525 ni une attestation individuelle de l’éditeur. Il ne remplace pas la validation de conformité fiscale.</p>
  </>;
}
