import { currencyOf, currencyUnit } from "@/lib/money";
import { MoneyProvider, useMoney } from "@/lib/money-context";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState, useRef, useEffect, useCallback } from "react";
import { Banknote, CreditCard, Minus, Plus, Ticket, Trash2, Lock, Unlock, Printer, History, Download } from "lucide-react";
import { toast } from "sonner";
import { RestaurantGuard } from "@/components/RestaurantGuard";
import { Crumbs } from "@/components/Crumbs";
import { ItemConfigurator } from "@/components/ItemDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { getPosRestaurant, getPosState, openPosSession, closePosSession, createPosOrder, getPosReceipts, getPosClosures, type PosReceipt } from "@/lib/pos-register.functions";
import { posEnabled, changeDue, CASH_QUICK_AMOUNTS, posClosuresCsv, posRegisterScreen, POS_TENDER_LABELS, type PosTenderMethod, type ZReport } from "@/lib/pos-register";
import type { Restaurant } from "@/lib/shop";
import { printPosReceipt, printPosReport, type PosReportTicket } from "@/lib/pos-print";
import type { TicketShop } from "@/lib/ticket";
import { getCatalog } from "@/lib/catalogs";
import { withOptions, loadOptionData, EMPTY_OPTIONS } from "@/lib/menu-options";
import { unitPrice, describeSelections, type MenuItem, type Selections } from "@/lib/menu";
const lineDetail = (it: MenuItem | undefined, sel: Selections) => it ? describeSelections(it, sel).join(" · ") : "";
import { cn } from "@/lib/utils";
import { KioskLoyaltyField } from "@/components/KioskLoyaltyField";
import { useLoyaltyCard } from "@/hooks/use-loyalty-card";
import { loyaltyRedemption } from "@/lib/loyalty";
import { featuresOf } from "@/lib/features";
import { directDiscount, paymentRemaining, posMonthlyCsv, type PosPayment, type PosDiscount } from "@/lib/pos-register";
import { logPosPrint } from "@/lib/pos-backoffice.functions";
import { saveCache, loadCache, saveSlugIndex, restaurantIdForSlug, loadOutbox, saveOutbox, enqueueSale, flushOutbox, isNetworkError, nextProvisional, offlineBlocker, retrySale, type OfflineSale } from "@/lib/pos-offline";
import { printPosLines, correctionTicketLines } from "@/lib/pos-print";
import { GraduationCap, WifiOff, RefreshCw, Search, X, ShoppingBag, Settings2, ArrowLeft, Maximize, Minimize, Utensils, Package, Clock3, ArrowRight, Gift } from "lucide-react";
import { PosProductTile } from "@/components/PosProductTile";
import { ThemeToggle } from "@/lib/theme";
import { getParkedCarts, parkPosCart, recallPosCart, addPosCashMovement, voidPosSale, logPosAccess, logPosTraining } from "@/lib/pos-operations.functions";
import { nextTrainingNumber, trainingTicketLines } from "@/lib/pos-offline";

export const Route = createFileRoute("/_authenticated/espace/$slug/caisse")({
  head: () => ({
    meta: [
      { title: "Caisse comptoir — LC Digitale" },
      { name: "description", content: "Encaissement au comptoir : saisie rapide, espèces, carte et titres restaurant." },
      { property: "og:title", content: "Caisse comptoir" },
      { property: "og:description", content: "Écran de caisse tactile du restaurant." },
      { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => <RestaurantGuard level="cashier"><Page /></RestaurantGuard>,
});

type Line = { key: string; itemId: string; sel: Selections; qty: number };

function Page() {
  const { slug } = Route.useParams();
  const load = useServerFn(getPosRestaurant);
  const { data: fresh, error, refetch } = useQuery({ queryKey: ["pos-restaurant", slug], queryFn: async () => {
    const row = await load({ data: { slug } }); saveSlugIndex(slug, row.id); saveCache(row.id, "restaurant", row); return row;
  }, retry: 1 });
  const cachedId = typeof window === "undefined" ? null : restaurantIdForSlug(slug);
  const cached = cachedId ? loadCache<Restaurant>(cachedId, "restaurant")?.value ?? null : null;
  const r = fresh ?? (error && isNetworkError(error) ? cached : null);
  if (error && !r) return (
    <main className="mx-auto max-w-xl space-y-4 p-6" role="alert">
      <h1 className="text-2xl font-semibold">Caisse indisponible</h1>
      <p className="text-muted-foreground">{error.message} Vérifiez la connexion Wi-Fi de la tablette puis réessayez.</p>
      <Button className="min-h-12" onClick={() => void refetch()}>Réessayer</Button>
    </main>
  );
  if (!r) return <RegisterLoading />;
  if (!posEnabled(r)) return (
    <main className="mx-auto max-w-xl space-y-4 p-6">
      <h1 className="text-2xl font-semibold">Caisse comptoir</h1>
      <p className="text-muted-foreground">Le mode Caisse comptoir n'est pas activé pour ce restaurant. La caisse actuelle reste utilisée.</p>
      <Button asChild variant="secondary"><Link to="/espace/$slug" params={{ slug }}>Retour</Link></Button>
    </main>
  );
  return <MoneyProvider currency={currencyOf(r)}><Register restaurantId={r.id} name={r.name} slug={slug} restaurant={r} /></MoneyProvider>;
}

function Register({ restaurantId, name, slug, restaurant }: { restaurantId: string; name: string; slug: string; restaurant: Restaurant }) {
  const euro = useMoney();
  const qc = useQueryClient();
  const state = useServerFn(getPosState);
  const open = useServerFn(openPosSession);
  const close = useServerFn(closePosSession);
  const sell = useServerFn(createPosOrder);
  const [loyaltyToken, setLoyaltyToken] = useState<string | null>(null);
  const loyaltyOn = featuresOf(restaurant.enabled_features).loyalty;
  const { card: loyaltyCard } = useLoyaltyCard(slug, loyaltyOn, loyaltyToken);
  const park = useServerFn(parkPosCart); const recall = useServerFn(recallPosCart); const getParked = useServerFn(getParkedCarts);
  const moveCash = useServerFn(addPosCashMovement); const voidSale = useServerFn(voidPosSale);
  const logAccess = useServerFn(logPosAccess); const logTraining = useServerFn(logPosTraining);
  const [training, setTrainingState] = useState(() => typeof sessionStorage !== "undefined" && sessionStorage.getItem(`pos-training:${restaurantId}`) === "1");
  const setTraining = async (on: boolean) => { try { await logTraining({ data: { restaurantId, kind: on ? "training_start" : "training_end" } }); } catch (e) { toast.error((e as Error).message); return; } sessionStorage.setItem(`pos-training:${restaurantId}`, on ? "1" : "0"); setTrainingState(on); toast.success(on ? "Mode formation activé : aucune vente ne sera enregistrée." : "Mode formation terminé : retour aux vraies ventes."); };
  useEffect(() => { const key = `pos-access:${restaurantId}`; if (typeof sessionStorage === "undefined" || sessionStorage.getItem(key)) return; void logAccess({ data: { restaurantId, device: navigator.userAgent.slice(0, 200) } }).then(() => sessionStorage.setItem(key, "1")).catch(() => undefined); }, [restaurantId, logAccess]);
  const loadReceipts = useServerFn(getPosReceipts);
  const loadClosures = useServerFn(getPosClosures);
  const logPrint = useServerFn(logPosPrint);
  const track = (kind: "print_receipt" | "reprint_receipt" | "print_report", ok: boolean, orderId?: string) => { void logPrint({ data: { restaurantId, kind, ok, orderId, sessionId: st?.session?.id } }).catch(() => undefined); };
  const [online, setOnline] = useState(() => typeof navigator === "undefined" || navigator.onLine);
  useEffect(() => { const up = () => setOnline(true), down = () => setOnline(false); window.addEventListener("online", up); window.addEventListener("offline", down); return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); }; }, []);
  const { data: stFresh, error: stError } = useQuery({ queryKey: ["pos-state", restaurantId], queryFn: async () => { const v = await state({ data: { restaurantId } }); saveCache(restaurantId, "state", v); setOnline(true); return v; }, refetchInterval: 15000, retry: 1 });
  const stCached = useMemo(() => loadCache<Awaited<ReturnType<typeof state>>>(restaurantId, "state")?.value, [restaurantId]);
  const offline = !online || (!!stError && isNetworkError(stError));
  const st = stFresh && !offline ? stFresh : offline ? (stFresh ?? stCached) : stFresh;
  const { data: optFresh } = useQuery({ queryKey: ["pos-options", restaurantId], queryFn: async () => { const v = await loadOptionData(supabase, restaurantId); saveCache(restaurantId, "options", v); return v; } });
  const options = optFresh ?? loadCache<typeof optFresh>(restaurantId, "options")?.value;
  const [outbox, setOutbox] = useState<OfflineSale[]>(() => loadOutbox(restaurantId));
  const [outboxOpen, setOutboxOpen] = useState(false);
  const flushing = useRef(false);
  const flush = useCallback(async () => {
    if (flushing.current) return; const pending = loadOutbox(restaurantId);
    if (!pending.some((x) => x.status === "pending")) return;
    flushing.current = true;
    try {
      const { remaining, synced } = await flushOutbox(pending, (x) => sell({ data: { restaurantId, requestId: x.requestId, mode: x.mode, lines: x.lines, payments: x.payments, offline: { soldAt: x.soldAt, provisional: x.provisional, sessionId: x.sessionId } } }));
      saveOutbox(restaurantId, remaining); setOutbox(remaining);
      if (synced) { toast.success(`${synced} vente(s) hors ligne synchronisée(s) avec leur numéro définitif.`); qc.invalidateQueries({ queryKey: ["pos-state", restaurantId] }); qc.invalidateQueries({ queryKey: ["pos-receipts", restaurantId] }); }
      if (remaining.some((x) => x.status === "rejected")) toast.error("Une vente hors ligne a été refusée : vérifiez la liste des ventes en attente.");
    } finally { flushing.current = false; }
  }, [restaurantId, sell, qc]);
  useEffect(() => { if (!offline) void flush(); }, [offline, flush]);
  useEffect(() => { const t = window.setInterval(() => { if (navigator.onLine) void flush(); }, 30000); return () => window.clearInterval(t); }, [flush]);
  const catalog = useMemo(() => withOptions(getCatalog(restaurant), options ?? EMPTY_OPTIONS), [restaurant, options]);
  const unit = currencyUnit(currencyOf(restaurant));
  const shop: TicketShop = { currency: currencyOf(restaurant), name, address: restaurant.address, phone: restaurant.phone, slug, customDomains: restaurant.config.customDomains, catalog, optionData: options, legal: restaurant.legal };
  const [tools, setTools] = useState(false);
  const [loyaltyOpen, setLoyaltyOpen] = useState(false);
  const [mobileCart, setMobileCart] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  useEffect(() => { const sync = () => setFullscreen(!!document.fullscreenElement); document.addEventListener("fullscreenchange", sync); return () => document.removeEventListener("fullscreenchange", sync); }, []);
  const toggleFullscreen = async () => { try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); } catch { toast.error("Le plein écran n’est pas disponible sur cet appareil."); } };
  const [cat, setCat] = useState<string>("");
  const [lines, setLines] = useState<Line[]>([]);
  const [item, setItem] = useState<string | null>(null);
  const [mode, setMode] = useState<"pickup" | "dine_in">("dine_in");
  const [pay, setPay] = useState(false);
  const [method, setMethod] = useState<PosTenderMethod>("cash");
  const [given, setGiven] = useState("");
  const [payments, setPayments] = useState<PosPayment[]>([]);
  const [part, setPart] = useState("");
  const [discount, setDiscount] = useState<PosDiscount | null>(null);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [discountType, setDiscountType] = useState<"percent" | "fixed">("percent");
  const [discountValue, setDiscountValue] = useState(""); const [discountReason, setDiscountReason] = useState("");
  const [parkOpen, setParkOpen] = useState(false); const [parkLabel, setParkLabel] = useState("");
  const [movement, setMovement] = useState(false); const [movementKind, setMovementKind] = useState<"in" | "out">("in");
  const [movementAmount, setMovementAmount] = useState(""); const [movementReason, setMovementReason] = useState("");
  const [voidOrder, setVoidOrder] = useState<PosReceipt | null>(null); const [voidReason, setVoidReason] = useState("");
  const [month, setMonth] = useState(new Intl.DateTimeFormat("fr-CA", { timeZone:"Europe/Paris",year:"numeric",month:"2-digit" }).format(new Date()));
  const {data: parked} = useQuery({queryKey:["pos-parked",restaurantId],queryFn:()=>getParked({data:{restaurantId}}),refetchInterval:15000});
  const [busy, setBusy] = useState(false);
  const [float, setFloat] = useState("0");
  const [closing, setClosing] = useState(false);
  const [counted, setCounted] = useState("");
  const [z, setZ] = useState<{ z_number: number; report: ZReport } | null>(null);
  const [tickets, setTickets] = useState(false);
  const [journal, setJournal] = useState(false);
  const [page, setPage] = useState(0);
  const [reportTicket, setReportTicket] = useState<PosReportTicket | null>(null);
  const [failedReceipt, setFailedReceipt] = useState<PosReceipt | null>(null);
  const saleLock = useRef(false);
  const requestId = useRef<string | null>(null);
  const { data: receipts } = useQuery({ queryKey: ["pos-receipts", restaurantId, st?.session?.id, page], enabled: tickets && !!st?.session, queryFn: () => loadReceipts({ data: { restaurantId, sessionId: st?.session?.id ?? "", page } }), refetchInterval: tickets ? 15000 : false });
  const { data: closures } = useQuery({ queryKey: ["pos-closures", restaurantId], enabled: journal, queryFn: () => loadClosures({ data: { restaurantId } }) });
  const refresh = () => qc.invalidateQueries({ queryKey: ["pos-state", restaurantId] });
  const printReport = async (t: PosReportTicket) => { const ok = await printPosReport(shop, t); track("print_report", ok); if (!ok) toast.error("Impression impossible. Vous pouvez réimprimer le rapport."); };
  const reprint = async (o: PosReceipt) => { const ok = await printPosReceipt(o, shop, true); track("reprint_receipt", ok, o.id); if (!ok) toast.error("Ticket enregistré, imprimante indisponible."); else if (failedReceipt?.id === o.id) setFailedReceipt(null); };
  const exportJournal = async (monthly = false) => {
    try {
      const rows = await loadClosures({ data: { restaurantId } });
      const url = URL.createObjectURL(new Blob([monthly ? posMonthlyCsv(rows,month) : posClosuresCsv(rows)], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a"); a.href = url; a.download = `${monthly ? `grand-livre-${month}` : "journal-Z"}-${slug}.csv`; a.click(); URL.revokeObjectURL(url);
    } catch (e) { toast.error((e as Error).message); }
  };
  const canManage = st?.canManage === true;
  const canDiscount = st?.canDiscount === true;
  const noSession = !st?.session;
  const journalControls = canManage && <><Button variant="secondary" className="min-h-12" onClick={() => {setTools(false);setJournal(true);}}><History />Journal Z</Button><Button asChild variant="secondary" className="min-h-12"><Link to="/espace/$slug/caisse/gestion" params={{ slug }}>Gestion caisse</Link></Button></>;
  const reports = <>
    <Dialog open={journal} onOpenChange={setJournal}><DialogContent className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>Journal des clôtures Z</DialogTitle></DialogHeader>
      <Button variant="secondary" className="min-h-12" onClick={()=>exportJournal()}><Download />Exporter CSV</Button>
      <Label htmlFor="ledger-month">Grand livre mensuel</Label><Input id="ledger-month" type="month" value={month} onChange={(e)=>setMonth(e.target.value)} /><Button variant="secondary" className="min-h-12" disabled={!/^\d{4}-\d{2}$/.test(month)} onClick={()=>exportJournal(true)}><Download />Exporter le mois avec TVA</Button>
      {!closures ? <p>Chargement…</p> : closures.length === 0 ? <p className="text-muted-foreground">Aucune clôture.</p> : closures.map((h) => <div key={h.id} className="flex items-center justify-between gap-3 border-b border-border py-3"><div><p className="font-semibold">Z n°{h.z_number} · {euro((h.z_report as unknown as ZReport).total)}</p><p className="text-sm text-muted-foreground">{h.closed_at ? new Date(h.closed_at).toLocaleString("fr-FR") : ""}</p></div><Button variant="secondary" className="min-h-12" aria-label={`Consulter Z ${h.z_number}`} onClick={() => { setJournal(false); setReportTicket({ kind: "Z", number: h.z_number ?? undefined, report: h.z_report as unknown as ZReport, openedAt: h.opened_at, at: h.closed_at ?? h.opened_at }); }}><Ticket /></Button></div>)}
    </DialogContent></Dialog>
    <Dialog open={!!reportTicket} onOpenChange={(v) => { if (!v) setReportTicket(null); }}><DialogContent className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>Ticket {reportTicket?.kind}{reportTicket?.number != null ? ` n°${reportTicket.number}` : " — en cours"}</DialogTitle></DialogHeader>
      {reportTicket && <><ReportView report={reportTicket.report} /><Button className="min-h-12" onClick={() => printReport(reportTicket)}><Printer />Imprimer le ticket {reportTicket.kind}</Button></>}
    </DialogContent></Dialog>
  </>;

  const activeCat = catalog.categories.find((c) => c.id === cat) ?? catalog.categories[0];
  const [search, setSearch] = useState("");
  const q = search.trim().toLocaleLowerCase("fr");
  const shown = q ? catalog.categories.flatMap((c) => c.items).filter((it, i, all) => all.findIndex((x) => x.id === it.id) === i && it.name.toLocaleLowerCase("fr").includes(q)) : (activeCat?.items ?? []);
  const priced = lines.map((l) => { const it = catalog.itemsById[l.itemId]; return { ...l, it, total: it ? unitPrice(it, l.sel) * l.qty : 0 }; });
  const qtyByItem = lines.reduce<Record<string, number>>((m, l) => { m[l.itemId] = (m[l.itemId] ?? 0) + l.qty; return m; }, {});
  const itemCount = lines.reduce((a, l) => a + l.qty, 0);
  const subtotal = Math.round(priced.reduce((a, l) => a + l.total, 0) * 100) / 100;
  let discountAmount = 0; let discountError = "";
  try { discountAmount = directDiscount(subtotal,discount); } catch(e) { discountError=(e as Error).message; }
  const loyaltyRed = loyaltyCard ? loyaltyRedemption(loyaltyCard.points, subtotal - discountAmount, loyaltyCard.settings, 0) : null;
  const total = Math.round((subtotal-discountAmount-(loyaltyRed?.discount ?? 0))*100)/100;
  const remaining = paymentRemaining(total,payments);
  const partN = part ? Number(part.replace(",",".")) : remaining;
  const givenN = Number(given.replace(",", "."));
  const change = method === "cash" ? changeDue(partN, given ? givenN : partN) : 0;
  const clearCart = () => { setLines([]); setDiscount(null); setLoyaltyToken(null); setPayments([]); setPart(""); setGiven(""); requestId.current=null; };

  const addLine = (itemId: string, sel: Selections, qty: number) => {
    const key = itemId + JSON.stringify(sel);
    setLines((p) => p.some((l) => l.key === key) ? p.map((l) => l.key === key ? { ...l, qty: l.qty + qty } : l) : [...p, { key, itemId, sel, qty }]);
  };
  const tap = (id: string) => { const it = catalog.itemsById[id]; if (!it) return; if ((it.options?.length ?? 0) > 0 || it.builder) setItem(id); else addLine(id, {}, 1); };

  const checkout = async () => {
    if (saleLock.current) return;
    saleLock.current = true;
    setBusy(true);
    try {
      requestId.current ??= crypto.randomUUID();
      const settled = payments.length ? payments : [{method,amount:total,...(method === "cash" && given ? {given:givenN} : {})}];
      if (training) {
        const ref = nextTrainingNumber(restaurantId); const at = new Date().toISOString();
        void logTraining({ data: { restaurantId, kind: "training_sale", ref, total, lines: priced.length } }).catch(() => undefined);
        clearCart(); setPay(false); setMethod("cash"); requestId.current = null;
        toast.success(`Ticket de formation ${ref} — aucune vente enregistrée`);
        await printPosLines(trainingTicketLines(name, ref, at, priced.map((l) => `${l.qty} x ${l.it?.name ?? l.itemId}  ${euro(l.total)}`), `TOTAL (FORMATION)  ${euro(total)}`, settled.map((p) => `${POS_TENDER_LABELS[p.method]}  ${euro(p.amount)}`)), false);
        return;
      }
      const saleOffline = async () => {
        const blocker = offlineBlocker({ hasDiscount: !!discount, hasLoyalty: !!loyaltyToken, sessionId: st?.session?.id });
        if (blocker) throw new Error(blocker);
        const provisional = nextProvisional(restaurantId); const soldAt = new Date().toISOString();
        const sale = { requestId: requestId.current!, provisional, soldAt, sessionId: st!.session!.id, mode, lines: lines.map(({ itemId, sel, qty }) => ({ itemId, sel, qty })), payments: settled, total };
        setOutbox(enqueueSale(restaurantId, sale)); requestId.current = null;
        const cash = settled.some((p) => p.method === "cash"); const given = settled.find((p) => p.method === "cash")?.given;
        toast.success(`Vente ${provisional} enregistrée hors ligne${given && given > total ? ` — rendu ${euro(given - total)}` : ""}`);
        clearCart(); setPay(false); setMethod("cash");
        const printed = await printPosLines([name, `TICKET PROVISOIRE ${provisional}`, new Date(soldAt).toLocaleString("fr-FR", { timeZone: "Europe/Paris" }), "--------------------------------",
          ...priced.map((l) => `${l.qty} x ${l.it?.name ?? l.itemId}  ${euro(l.total)}`), "--------------------------------", `TOTAL TTC  ${euro(total)}`,
          ...settled.map((p) => `${POS_TENDER_LABELS[p.method]}  ${euro(p.amount)}`), "", "Numéro définitif attribué", "à la synchronisation."], cash);
        if (!printed) toast.error("Vente gardée, imprimante indisponible.");
      };
      if (offline) { await saleOffline(); return; }
      let res;
      try { res = await sell({ data: { restaurantId, requestId: requestId.current, mode, lines: lines.map(({ itemId, sel, qty }) => ({ itemId, sel, qty })), discount, ...(loyaltyToken ? { loyalty_card: loyaltyToken } : {}), payments:settled } }); }
      catch (e) { if (isNetworkError(e)) { setOnline(false); await saleOffline(); return; } throw e; }
      requestId.current = null;
      toast.success(`Ticket n°${res.pos_receipt_number} encaissé${res.pos_tender.change ? ` — rendu ${euro(res.pos_tender.change)}` : ""}`);
      clearCart(); setPay(false); setMethod("cash"); refresh();
      qc.invalidateQueries({ queryKey: ["pos-receipts", restaurantId] });
      const printed = await printPosReceipt(res, shop); track("print_receipt", printed, res.id); if (!printed) { setFailedReceipt(res); toast.error("Vente encaissée, mais impression impossible. Réimprimez le ticket sans encaisser à nouveau."); }
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); saleLock.current = false; }
  };

  if (!st) return <RegisterLoading />;

  const screen = posRegisterScreen({ training, hasSession: !!st.session, canManage });

  if (screen === "closed-cashier") return (
    <main className="mx-auto max-w-xl space-y-4 p-6">
      <Crumbs slug={slug} page="Caisse" />
      <h1 className="text-2xl">Caisse fermée</h1>
      <p className="text-muted-foreground">Le responsable doit ouvrir la caisse avant votre premier encaissement. Vous pouvez vous entraîner : aucune vente enregistrée, aucun numéro fiscal.</p>
      <Button className="min-h-14 w-full text-lg" disabled={offline} onClick={() => void setTraining(true)}><GraduationCap />S'entraîner en mode formation</Button>
      <Button asChild variant="secondary" className="min-h-12 w-full"><Link to="/espace">Mes restaurants</Link></Button>
    </main>
  );

  if (screen === "open-session") return (
    <main className="mx-auto max-w-xl space-y-6 p-6">
      <Crumbs slug={slug} page="Caisse" />
      <h1 className="text-2xl font-semibold">Ouvrir la caisse</h1>
      <div className="space-y-2"><Label htmlFor="float">Fond de caisse ({unit})</Label><Input id="float" inputMode="decimal" className="h-14 text-lg" value={float} onChange={(e) => setFloat(e.target.value)} /></div>
      <Button className="min-h-14 w-full text-lg" onClick={async () => { try { await open({ data: { restaurantId, openingFloat: Number(float.replace(",", ".")) || 0 } }); refresh(); } catch (e) { toast.error((e as Error).message); } }}><Unlock />Ouvrir la caisse</Button>
      <Button variant="secondary" className="min-h-12 w-full" disabled={offline} onClick={() => void setTraining(true)}><GraduationCap />S'entraîner en mode formation</Button>
      {journalControls}
      {reports}
      {z && <ReportView report={z.report} />}
      {st.history.length > 0 && (
        <section className="space-y-2"><h2 className="font-semibold">Dernières clôtures</h2>
          {st.history.map((h) => { const rep = h.z_report as unknown as ZReport | null; return <div key={h.id} className="flex items-center justify-between gap-2 border-b border-border py-3 text-sm"><span>Z n°{h.z_number} — {h.closed_at ? new Date(h.closed_at).toLocaleString("fr-FR") : ""}<br />{euro(rep?.total ?? 0)}</span><Button variant="secondary" className="min-h-12" aria-label={`Imprimer Z ${h.z_number}`} onClick={() => { if (rep && h.closed_at) printReport({ kind: "Z", number: h.z_number ?? undefined, openedAt: h.opened_at, at: h.closed_at, report: rep }); }}><Printer /></Button></div>; })}
        </section>
      )}
    </main>
  );

  return (
    <main className="pos-register flex h-full min-h-0 flex-col" data-mobile-cart={mobileCart}>
      {offline && <p role="status" className="flex items-center gap-2 bg-destructive/10 px-3 py-2 text-sm text-destructive"><WifiOff className="size-4 shrink-0" />Connexion perdue : espèces, titres restaurant et terminal CB autonome restent possibles. Tickets provisoires, envoi automatique au retour du réseau.</p>}
      <Dialog open={outboxOpen} onOpenChange={setOutboxOpen}><DialogContent className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>Ventes hors ligne en attente</DialogTitle></DialogHeader>
        {outbox.length === 0 ? <p className="text-muted-foreground">Toutes les ventes sont synchronisées.</p> : <ul className="divide-y rounded-lg border">{outbox.map((x) => <li key={x.requestId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3">
          <div className="min-w-0"><p className="font-medium">{x.provisional} · {euro(x.total)}</p><p className="truncate text-sm text-muted-foreground">{new Date(x.soldAt).toLocaleString("fr-FR")}{x.status === "rejected" ? ` · Refusée : ${x.error ?? ""}` : " · En attente"}</p></div>
          {x.status === "rejected" && <Button variant="secondary" className="min-h-12 shrink-0" onClick={() => { const n = retrySale(loadOutbox(restaurantId), x.requestId); saveOutbox(restaurantId, n); setOutbox(n); void flush(); }}>Renvoyer</Button>}
        </li>)}</ul>}
        <Button className="min-h-12" disabled={offline || !outbox.some((x) => x.status === "pending")} onClick={() => void flush()}><RefreshCw />Synchroniser maintenant</Button>
        {outbox.some((x) => x.status === "rejected") && <p className="text-sm text-muted-foreground">Une vente refusée reste gardée sur cette tablette. Corrigez la cause (caisse clôturée, plat retiré) puis renvoyez-la, ou saisissez-la à nouveau en caisse.</p>}
      </DialogContent></Dialog>
      {training && <p role="status" className="bg-primary/10 px-3 py-2 text-center text-sm font-semibold text-primary">Mode formation : les encaissements sont fictifs, sans numéro fiscal ni effet sur les ventes.</p>}
      <header className="pos-header">
        <div className="flex min-w-0 items-center gap-3">
          <Button asChild size="icon" variant="ghost" className="size-12 shrink-0" title="Mes restaurants"><Link to="/espace" aria-label="Mes restaurants"><ArrowLeft /></Link></Button>
          {restaurant.logo_url && <img src={restaurant.logo_url} alt="" className="hidden size-11 shrink-0 rounded-lg object-contain sm:block" />}
          <div className="min-w-0"><p className="truncate text-xs font-medium text-muted-foreground">Caisse comptoir</p><h1 className="pos-title">{name}</h1></div>
        </div>
        <div className="pos-header-actions">
          <span className="pos-session"><span className={cn("size-2 rounded-full", offline ? "bg-destructive" : "bg-success")} />{offline ? "Hors ligne" : noSession ? "Mode formation" : "Caisse ouverte"}</span>
          {(offline || outbox.length > 0) && <Button variant={outbox.some((x) => x.status === "rejected") ? "destructive" : "outline"} className="min-h-12" onClick={() => setOutboxOpen(true)}><RefreshCw />{outbox.length} en attente</Button>}
          {!noSession && <Button variant="outline" className="min-h-12" onClick={()=>setParkOpen(true)}><Clock3 /><span className="hidden sm:inline">En attente</span><span className="font-semibold tabular-nums">{parked?.length ?? 0}</span></Button>}
          <ThemeToggle className="size-12" />
          <Button size="icon" variant="ghost" className="hidden size-12 sm:inline-flex" title={fullscreen ? "Quitter le plein écran" : "Plein écran"} aria-label={fullscreen ? "Quitter le plein écran" : "Plein écran"} onClick={() => void toggleFullscreen()}>{fullscreen ? <Minimize /> : <Maximize />}</Button>
          <Button size="icon" variant="outline" className="size-12" title="Actions de caisse" aria-label="Actions de caisse" onClick={() => setTools(true)}><Settings2 /></Button>
        </div>
      </header>
      <Dialog open={tools} onOpenChange={setTools}><DialogContent className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>Actions de caisse</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">{st.session ? <>Ouverte le {new Date(st.session.opened_at).toLocaleString("fr-FR")}{canManage ? ` · ${st.live?.orders ?? 0} ventes · ${euro(st.live?.total ?? 0)}` : " · Caissier"}</> : "Caisse non ouverte : entraînement sans vente ni numéro fiscal."}</p>
        <div className="grid grid-cols-2 gap-3">
          <Button variant={training ? "default" : "secondary"} className="col-span-2 min-h-12" disabled={offline} onClick={() => { setTools(false); void setTraining(!training); }}><GraduationCap />{training ? "Quitter le mode formation" : "Mode formation"}</Button>
          {canManage && <Button variant="secondary" className="min-h-12" onClick={()=>{setTools(false);setMovement(true);}}><Banknote />Mouvements</Button>}
          {!noSession && <Button variant="secondary" className="min-h-12" onClick={() => { setTools(false); setPage(0); setTickets(true); }}><History />Tickets</Button>}
          {canManage && <Button variant="secondary" className="min-h-12" onClick={async () => { try { const fresh = await state({ data: { restaurantId } }); if (fresh.session && fresh.live) {setTools(false);setReportTicket({ kind: "X", openedAt: fresh.session.opened_at, at: new Date().toISOString(), report: fresh.live });} else { refresh(); toast.error("La caisse est fermée."); } } catch (e) { toast.error((e as Error).message); } }}><Ticket />Ticket X</Button>}
          {journalControls}
          <Button asChild variant="ghost"><Link to="/espace">Retour</Link></Button>
          {canManage && <Button variant="secondary" className="min-h-12" disabled={offline || outbox.length > 0} title={outbox.length ? "Synchronisez les ventes hors ligne avant la clôture" : undefined} onClick={() => {setTools(false);setClosing(true);}}><Lock />Clôturer</Button>}
        </div>
      </DialogContent></Dialog>
      {failedReceipt && <div className="flex items-center justify-between gap-2 border-b border-border p-2 text-sm text-destructive"><span>Ticket n°{failedReceipt.pos_receipt_number} : impression à relancer</span><Button variant="secondary" onClick={() => reprint(failedReceipt)}><Printer />Réimprimer</Button></div>}
      <div className="pos-body grid min-h-0 flex-1">
        <section className="pos-catalog flex min-h-0 flex-col" aria-label="Carte des articles">
          <div className="pos-catalog-top">
            <div className="flex min-w-0 items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">{q ? "Résultats de recherche" : activeCat?.label ?? "Carte"}<span className="ml-2 text-sm font-normal text-muted-foreground">{shown.length}</span></h2>
              <div className="relative min-w-0 flex-1 sm:max-w-72">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input aria-label="Rechercher un article" placeholder="Rechercher un article…" value={search} onChange={(e) => setSearch(e.target.value)} className="h-12 bg-card pl-10 pr-11 text-base" />
                {search && <Button size="icon" variant="ghost" aria-label="Effacer la recherche" onClick={() => setSearch("")} className="absolute right-1 top-1/2 size-10 -translate-y-1/2"><X /></Button>}
              </div>
            </div>
            <nav aria-label="Catégories" className="pos-categories">
              {catalog.categories.map((c) => { const on = !q && activeCat?.id === c.id; const n = c.items.reduce((a, it) => a + (qtyByItem[it.id] ?? 0), 0); return (
                <Button key={c.id} variant="ghost" aria-pressed={on} onClick={() => { setSearch(""); setCat(c.id); }} className={cn("pos-category", on && "pos-category-active")}>
                  <span>{c.label}</span>{n > 0 && <span className="pos-category-count">{n}</span>}
                </Button>); })}
            </nav>
          </div>
          <div className="pos-products">
            {shown.length === 0 && <div className="col-span-full py-12 text-center"><Search className="mx-auto mb-4 size-6 text-muted-foreground" aria-hidden /><p className="font-medium">{q ? "Aucun article trouvé" : "Cette catégorie est vide"}</p>{q && <Button variant="link" className="mt-2 min-h-12" onClick={() => setSearch("")}>Effacer la recherche</Button>}</div>}
            {shown.map((it) => <PosProductTile key={it.id} item={it} quantity={qtyByItem[it.id] ?? 0} price={euro(it.price)} onSelect={() => tap(it.id)} />)}
          </div>
        </section>
        <aside className="pos-cart flex min-h-0 flex-col bg-card" aria-label="Commande en cours">
          <div className="pos-mode grid grid-cols-2 gap-1">
            {(["dine_in", "pickup"] as const).map((m) => <Button variant="ghost" key={m} aria-pressed={mode === m} onClick={() => setMode(m)} className={cn("min-h-12", mode === m ? "bg-card text-primary shadow-sm" : "text-muted-foreground")}>
              {m === "dine_in" ? <Utensils /> : <Package />}{m === "dine_in" ? "Sur place" : "À emporter"}
            </Button>)}
          </div>
          <div className="flex items-baseline justify-between px-5 pt-4"><h2 className="text-lg font-semibold">Commande en cours</h2><span className="text-sm text-muted-foreground tabular-nums">{itemCount} article{itemCount > 1 ? "s" : ""}</span></div>
          <ul className="pos-cart-lines flex-1 overflow-y-auto px-5">
            {priced.length === 0 && <li className="flex h-full min-h-32 flex-col items-center justify-center gap-3 py-6 text-center text-sm text-muted-foreground"><ShoppingBag className="size-10 text-border" aria-hidden /><span className="font-medium text-foreground">Nouvelle commande</span></li>}
            {priced.map((l) => { const detail = lineDetail(l.it, l.sel); return (
              <li key={l.key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-3 border-b border-border py-4">
                <div className="flex min-w-0 gap-3">{l.it?.image && <img src={l.it.image} alt="" className="size-12 shrink-0 rounded-lg bg-muted object-cover" />}<div className="min-w-0"><p className="font-semibold leading-tight">{l.it?.name}</p>{detail && <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{detail}</p>}</div></div>
                <span className="text-right font-bold tabular-nums">{euro(l.total)}</span>
                <div className="col-span-2 flex items-center gap-2">
                  <Button size="icon" variant="secondary" className="size-11" aria-label={`Retirer un ${l.it?.name ?? "article"}`} onClick={() => setLines((p) => p.flatMap((x) => x.key !== l.key ? [x] : x.qty > 1 ? [{ ...x, qty: x.qty - 1 }] : []))}>{l.qty > 1 ? <Minus /> : <Trash2 />}</Button>
                  <span className="w-8 text-center text-lg font-bold tabular-nums">{l.qty}</span>
                  <Button size="icon" variant="secondary" className="size-11" aria-label={`Ajouter un ${l.it?.name ?? "article"}`} onClick={() => setLines((p) => p.map((x) => x.key === l.key ? { ...x, qty: x.qty + 1 } : x))}><Plus /></Button>
                </div>
              </li>); })}
          </ul>
          <div className="pos-cart-footer space-y-3 border-t border-border p-4">
            {loyaltyOn && lines.length > 0 && <Button variant="outline" className="min-h-11 w-full justify-start" onClick={() => setLoyaltyOpen(true)}><Gift />{loyaltyToken ? loyaltyRed ? `Fidélité : −${euro(loyaltyRed.discount)}` : "Carte fidélité associée" : "Carte fidélité"}</Button>}
            {(canDiscount || !noSession) && <div className="flex gap-2">{canDiscount && <Button variant="secondary" className="min-h-11 flex-1" disabled={!lines.length} onClick={()=>setDiscountOpen(true)}>Remise{discount ? ` · ${euro(discountAmount)}` : ""}</Button>}{!noSession && <Button variant="secondary" className="min-h-11 flex-1" disabled={!lines.length} onClick={()=>setParkOpen(true)}>Mettre en attente</Button>}</div>}
            {(discount || loyaltyRed) && <div className="space-y-1 text-sm text-muted-foreground"><div className="flex justify-between"><span>Sous-total</span><span className="tabular-nums">{euro(subtotal)}</span></div>{discount && <div className="flex justify-between"><span>{discount.reason}</span><span className="tabular-nums">−{euro(discountAmount)}</span></div>}{loyaltyRed && <div className="flex justify-between"><span>Fidélité</span><span className="tabular-nums">−{euro(loyaltyRed.discount)}</span></div>}</div>}
            {discountError && <p className="text-sm text-destructive">{discountError}</p>}
            <div className="flex items-baseline justify-between"><span className="text-sm text-muted-foreground">Total TTC</span><strong className="text-3xl tabular-nums">{euro(total)}</strong></div>
            <div className="flex gap-2">
              <Button variant="ghost" className="min-h-16 shrink-0" disabled={!lines.length} onClick={clearCart} aria-label="Vider"><Trash2 /></Button>
              <Button className="min-h-14 flex-1 justify-between px-5 text-lg" disabled={!lines.length || !!discountError || total<=0} onClick={() => {setPayments([]);setPart("");setPay(true);}}><span>Encaisser</span><ArrowRight /></Button>
            </div>
          </div>
        </aside>
      </div>

      <div className="pos-mobile-switch"><Button variant={mobileCart ? "outline" : "default"} className="min-h-12 flex-1" onClick={() => setMobileCart(false)}>Carte</Button><Button variant={mobileCart ? "default" : "outline"} className="min-h-12 flex-1 justify-between" onClick={() => setMobileCart(true)}><span>Commande · {itemCount}</span><span className="tabular-nums">{euro(total)}</span></Button></div>

      <ItemConfigurator item={item ? catalog.itemsById[item] ?? null : null} catalog={catalog} onClose={() => setItem(null)} onAdd={(id, sel, q) => { addLine(id, sel, q); setItem(null); }} />

      <Dialog open={loyaltyOpen} onOpenChange={setLoyaltyOpen}><DialogContent className="pos-loyalty-dialog max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>Carte fidélité</DialogTitle></DialogHeader><KioskLoyaltyField slug={slug} token={loyaltyToken} onToken={setLoyaltyToken} summary={!loyaltyCard ? "Carte introuvable" : loyaltyRed ? `Fidélité : −${euro(loyaltyRed.discount)}` : `Cagnotte : ${euro(loyaltyCard.value)}`} /></DialogContent></Dialog>

      {reports}
      <Dialog open={tickets} onOpenChange={setTickets}><DialogContent className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>Tickets de la session · {receipts?.count ?? 0}</DialogTitle></DialogHeader>
        {!receipts ? <p>Chargement…</p> : receipts.receipts.length === 0 ? <p className="text-muted-foreground">Aucun ticket.</p> : receipts.receipts.map((o) => <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3"><div><p className="font-semibold">Ticket n°{o.pos_receipt_number} · {euro(Number(o.total))}</p><p className="text-sm text-muted-foreground">{o.created_at ? new Date(o.created_at).toLocaleTimeString("fr-FR") : ""} · {(o.pos_payments ?? [o.pos_tender]).map((p)=>POS_TENDER_LABELS[p.method]).join(" + ")}{o.status === "cancelled" ? " · Annulé" : ""}</p></div><div className="flex gap-2"><Button variant="secondary" className="min-h-12" aria-label={`Réimprimer ticket ${o.pos_receipt_number}`} onClick={() => reprint(o)}><Printer /></Button>{canManage && <Button variant="destructive" className="min-h-12" disabled={o.status==="cancelled"} aria-label={`Annuler ticket ${o.pos_receipt_number}`} onClick={()=>{setTickets(false);setVoidOrder(o);}}>Annuler</Button>}</div></div>)}
        <div className="flex justify-between gap-2"><Button variant="secondary" className="min-h-12" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>Précédents</Button><Button variant="secondary" className="min-h-12" disabled={(page + 1) * 30 >= (receipts?.count ?? 0)} onClick={() => setPage((p) => p + 1)}>Suivants</Button></div>
      </DialogContent></Dialog>
      <Dialog open={pay} onOpenChange={(v) => { if (!busy) setPay(v); }}>
        <DialogContent>
          <DialogHeader><DialogTitle>Encaisser {euro(total)}</DialogTitle></DialogHeader>
          <p className="text-xl font-semibold">Reste à payer : {euro(remaining)}</p>
          {payments.map((p,i)=><div key={i} className="flex justify-between gap-2"><span>{POS_TENDER_LABELS[p.method]} · {euro(p.amount)}{p.change ? ` · rendu ${euro(p.change)}` : ""}</span><Button size="icon" variant="ghost" aria-label={`Retirer règlement ${i+1}`} onClick={()=>setPayments((ps)=>ps.filter((_,j)=>j!==i))}><Trash2 /></Button></div>)}
          <Label htmlFor="part">Part à régler ({unit})</Label><Input id="part" inputMode="decimal" value={part} placeholder={remaining.toFixed(2)} onChange={(e)=>setPart(e.target.value)} />
          <div className="grid grid-cols-3 gap-2">
            {([["cash", Banknote], ["card", CreditCard], ["meal_voucher", Ticket]] as const).map(([m, Icon]) => (
              <Button key={m} variant={method === m ? "default" : "secondary"} className="h-20 flex-col" onClick={() => setMethod(m)}><Icon />{POS_TENDER_LABELS[m]}</Button>
            ))}
          </div>
          {method === "cash" && (
            <div className="space-y-2">
              <Label htmlFor="given">Montant remis ({unit})</Label>
              <Input id="given" inputMode="decimal" className="h-14 text-lg" placeholder={total.toFixed(2)} value={given} onChange={(e) => setGiven(e.target.value)} />
              <div className="grid grid-cols-3 gap-2"><Button variant="secondary" className="min-h-12" onClick={() => setGiven(partN.toFixed(2))}>Compte juste</Button>{CASH_QUICK_AMOUNTS.map((b) => <Button key={b} variant="secondary" className="min-h-12" onClick={() => setGiven(String(b))}>{euro(b)}</Button>)}</div>
              <p className={cn("text-lg font-semibold", change == null && "text-destructive")}>{change == null ? "Montant insuffisant" : `Rendu : ${euro(change)}`}</p>
            </div>
          )}
          {method === "card" && <p className="text-sm text-muted-foreground">Encaissez sur le terminal bancaire puis validez.</p>}
          <Button variant="secondary" className="min-h-12" disabled={busy || remaining<=0 || !Number.isFinite(partN) || partN<=0 || partN>remaining || change==null} onClick={()=>{setPayments((ps)=>[...ps,{method,amount:partN,...(method==="cash" ? {given:given ? givenN : partN,change:change ?? 0} : {})}]);setPart("");setGiven("");}}>Ajouter ce règlement</Button>
          {loyaltyRed && loyaltyCard?.settings.cardOnly && <p className="text-sm text-muted-foreground">Cagnotte fidélité : règlement par carte bancaire uniquement.</p>}
          <Button className="min-h-14 text-lg" disabled={busy || (payments.length>0 ? remaining!==0 : partN!==total || change == null)} onClick={checkout}>Valider l'encaissement</Button>
        </DialogContent>
      </Dialog>

      <Dialog open={discountOpen} onOpenChange={setDiscountOpen}><DialogContent><DialogHeader><DialogTitle>Remise comptoir</DialogTitle></DialogHeader><div className="flex gap-2">{(["percent","fixed"] as const).map((t)=><Button key={t} variant={t===discountType ? "default" : "secondary"} onClick={()=>setDiscountType(t)}>{t==="percent" ? "%" : unit}</Button>)}</div><Label htmlFor="discount-value">Valeur de la remise</Label><Input id="discount-value" inputMode="decimal" value={discountValue} onChange={(e)=>setDiscountValue(e.target.value)} /><Label htmlFor="discount-reason">Motif de remise</Label><Input id="discount-reason" value={discountReason} onChange={(e)=>setDiscountReason(e.target.value)} /><Button className="min-h-12" onClick={()=>{try{const d:PosDiscount={type:discountType,value:Number(discountValue.replace(",",".")),reason:discountReason};directDiscount(subtotal,d);setDiscount(d);setDiscountOpen(false);}catch(e){toast.error((e as Error).message);}}}>Appliquer la remise</Button><Button variant="ghost" onClick={()=>{setDiscount(null);setDiscountOpen(false);}}>Retirer la remise</Button></DialogContent></Dialog>
      <Dialog open={parkOpen} onOpenChange={setParkOpen}><DialogContent className="max-h-[85dvh] overflow-y-auto"><DialogHeader><DialogTitle>Paniers en attente</DialogTitle></DialogHeader>{lines.length>0 && <><Label htmlFor="park-label">Nom du ticket en attente</Label><Input id="park-label" value={parkLabel} placeholder="Client suivant" onChange={(e)=>setParkLabel(e.target.value)} /><Button className="min-h-12" disabled={busy || !!discountError} onClick={async()=>{setBusy(true);try{await park({data:{restaurantId,requestId:crypto.randomUUID(),label:parkLabel||"Ticket en attente",draft:{mode,lines:lines.map(({itemId,qty,sel})=>({itemId,qty,sel})),discount}}});clearCart();setParkLabel("");setParkOpen(false);qc.invalidateQueries({queryKey:["pos-parked",restaurantId]});}catch(e){toast.error((e as Error).message);}finally{setBusy(false);}}}>Mettre ce panier en attente</Button></>}{parked?.map((p)=><div key={p.id} className="flex items-center justify-between gap-2 border-b border-border py-3"><span>{p.label}</span><Button variant="secondary" className="min-h-12" disabled={lines.length>0 || busy} onClick={async()=>{try{const d=await recall({data:{restaurantId,id:p.id}}) as unknown as {lines:Omit<Line,"key">[];mode:"pickup"|"dine_in";discount:PosDiscount|null};clearCart();setLines(d.lines.map((l)=>({...l,key:l.itemId+JSON.stringify(l.sel)})));setMode(d.mode);setDiscount(d.discount);setParkOpen(false);qc.invalidateQueries({queryKey:["pos-parked",restaurantId]});}catch(e){toast.error((e as Error).message);}}}>Reprendre</Button></div>)}</DialogContent></Dialog>
      <Dialog open={movement} onOpenChange={setMovement}><DialogContent><DialogHeader><DialogTitle>Mouvement d'espèces</DialogTitle></DialogHeader><div className="flex gap-2">{(["in","out"] as const).map((k)=><Button key={k} variant={movementKind===k ? "default" : "secondary"} onClick={()=>setMovementKind(k)}>{k==="in" ? "Entrée" : "Sortie"}</Button>)}</div><Label htmlFor="movement-amount">Montant du mouvement ({unit})</Label><Input id="movement-amount" inputMode="decimal" value={movementAmount} onChange={(e)=>setMovementAmount(e.target.value)} /><Label htmlFor="movement-reason">Motif du mouvement</Label><Input id="movement-reason" value={movementReason} onChange={(e)=>setMovementReason(e.target.value)} /><Button className="min-h-12" disabled={busy || movementReason.trim().length<3} onClick={async()=>{setBusy(true);try{await moveCash({data:{restaurantId,requestId:crypto.randomUUID(),kind:movementKind,amount:Number(movementAmount.replace(",",".")),reason:movementReason}});setMovement(false);setMovementAmount("");setMovementReason("");refresh();}catch(e){toast.error((e as Error).message);}finally{setBusy(false);}}}>Enregistrer le mouvement</Button>{st.live?.events?.map((e,i)=><p key={i} className="text-sm">{e.kind} · {euro(e.amount)} · {e.reason}</p>)}</DialogContent></Dialog>
      <Dialog open={!!voidOrder} onOpenChange={(v)=>{if(!v)setVoidOrder(null);}}><DialogContent><DialogHeader><DialogTitle>Annuler ticket n°{voidOrder?.pos_receipt_number}</DialogTitle></DialogHeader><p className="text-sm text-muted-foreground">Annulation intégrale avant clôture. Rendez les espèces au client ; pour la CB ou les titres, effectuez l'annulation sur le terminal. Aucun remboursement bancaire automatique.</p><Label htmlFor="void-reason">Motif d'annulation</Label><Input id="void-reason" value={voidReason} onChange={(e)=>setVoidReason(e.target.value)} /><Button variant="destructive" className="min-h-12" disabled={busy || voidReason.trim().length<3} onClick={async()=>{if(!voidOrder)return;setBusy(true);try{await voidSale({data:{restaurantId,orderId:voidOrder.id,requestId:crypto.randomUUID(),reason:voidReason}}).then((r)=>{if(r.correction){void printPosLines(correctionTicketLines(shop,{...r.correction}),false).then((ok)=>track("print_receipt",ok,voidOrder.id));}});setVoidOrder(null);setVoidReason("");refresh();qc.invalidateQueries({queryKey:["pos-receipts",restaurantId]});toast.success("Vente annulée : ticket d’annulation émis.");}catch(e){toast.error((e as Error).message);}finally{setBusy(false);}}}>Confirmer l'annulation</Button></DialogContent></Dialog>

      <Dialog open={closing} onOpenChange={setClosing}>
        <DialogContent>
          <DialogHeader><DialogTitle>Clôturer la caisse (ticket Z)</DialogTitle></DialogHeader>
          {st.live && <p className="text-sm">Espèces attendues : <b>{euro(st.live.expectedCash)}</b> (fond {euro(st.live.openingFloat)} + ventes espèces)</p>}
          <Label htmlFor="counted">Espèces comptées ({unit})</Label>
          <Input id="counted" inputMode="decimal" className="h-14 text-lg" value={counted} onChange={(e) => setCounted(e.target.value)} />
          {counted !== "" && st.live && <p>Écart : <b>{euro(Number(counted.replace(",", ".")) - st.live.expectedCash)}</b></p>}
          <Button className="min-h-14" disabled={busy || counted === "" || !Number.isFinite(Number(counted.replace(",", ".")))} onClick={async () => { setBusy(true); try { const res = await close({ data: { restaurantId, countedCash: Number(counted.replace(",", ".")) } }); setZ(res); setClosing(false); setCounted(""); const t: PosReportTicket = { kind: "Z", number: res.z_number, openedAt: res.opened_at, at: res.closed_at, report: res.report }; setReportTicket(t); refresh(); qc.invalidateQueries({ queryKey: ["pos-closures", restaurantId] }); await printReport(t); } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); } }}>Clôturer et imprimer le Z</Button>
        </DialogContent>
      </Dialog>
    </main>
  );
}

function RegisterLoading() {
  return <main className="space-y-6 p-6" role="status" aria-label="Chargement de la caisse"><span className="sr-only">Chargement de la caisse…</span><div className="h-14 rounded-lg bg-muted motion-safe:animate-pulse" /><div className="grid grid-cols-2 gap-4 sm:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <div key={i} className="aspect-[3/4] rounded-lg bg-muted motion-safe:animate-pulse" />)}</div></main>;
}

function ReportView({ report: r }: { report: ZReport }) {
  const euro = useMoney();
  return (
    <section className="space-y-2 py-3 text-sm">
      <p>Ventes : {r.orders} · Total {euro(r.total)}</p>
      {(Object.keys(r.byMethod) as PosTenderMethod[]).map((m) => <p key={m}>{POS_TENDER_LABELS[m]} : {r.byMethod[m].count} · {euro(r.byMethod[m].amount)}</p>)}
      <p>Fond de caisse : {euro(r.openingFloat)} · Espèces attendues : {euro(r.expectedCash)}</p>
      <p>Entrées : {euro(r.cashIn ?? 0)} · Sorties : {euro(r.cashOut ?? 0)}</p><p>Remises : {euro(r.discountTotal ?? 0)} · Annulations : {euro(r.cancelledAmount ?? 0)}</p>
      {(r.vat ?? []).map((v)=><p key={v.rate}>TVA {v.rate} % · HT {euro(v.ht)} · TVA {euro(v.vat)} · TTC {euro(v.ttc)}</p>)}
      {(r.events ?? []).map((e,i)=><p key={i} className="text-sm text-muted-foreground">{e.kind} · {euro(e.amount)} · {e.reason}</p>)}
      {r.countedCash != null ? <p>Espèces comptées : {euro(r.countedCash)} · Écart : <b>{euro(r.cashDifference ?? 0)}</b></p> : <p className="text-muted-foreground">Caisse toujours ouverte</p>}
    </section>
  );
}
