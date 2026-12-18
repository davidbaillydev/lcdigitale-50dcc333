import { useMoney } from "@/lib/money-context";
import { useOrdersPaused } from "@/hooks/use-orders-paused";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { useKioskLock } from "@/hooks/use-kiosk-lock";
import { kioskIdleAction } from "@/lib/kiosk-idle";
import { OrderingBanners } from "@/components/OrderingBanners";
import { FeatureOff } from "@/components/FeatureGate";
import { featuresOf } from "@/lib/features";
import { createFileRoute } from "@tanstack/react-router";
import { computeServiceFee, serviceFeeLabel } from "@/lib/service-fee";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, CreditCard, Minus, Monitor, Plus, ShoppingBag, Trash2, UtensilsCrossed, Banknote, QrCode } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { cn } from "@/lib/utils";
import { AllergenBadges, AllergenInfo, AllergenPicker } from "@/components/Allergens";
import { safeFor } from "@/lib/allergens";
import { useCart } from "@/lib/cart";
import { createKioskOrder, kioskStatus } from "@/lib/orders.functions";
import { abandonKioskQr, kioskQrAvailable, kioskQrStatus, startKioskQrPayment } from "@/lib/payments.functions";
import { kioskAccess, kioskIdentity, normalizeKioskId, type KioskAccess } from "@/lib/kiosk-readers";
import { applyKioskId } from "@/lib/kiosk-switch";
import { clearKioskDevice } from "@/lib/kiosk-device";
import { abandonKioskOrder, cancelKioskPayment, kioskPaymentStatus, kioskTerminalAvailable, startKioskCardPayment } from "@/lib/payments.functions";
import { activeGroups, adjustChoice, fromPrice, selectedExtras, selectionLines, groupCost, REMOVE_KEY, removableChoices, unitPrice, validateSelections, type MenuItem, type OptionGroup, type Selections } from "@/lib/menu";
import { itemImage } from "@/lib/menu-images";
import { BrandLogo } from "@/lib/brand";
import { ThemeToggle } from "@/lib/theme";
import { RestaurantBanner } from "@/components/RestaurantBanner";
import { PromoCodeField, type AppliedDiscount } from "@/components/PromoCodeField";
import { KioskLoyaltyField } from "@/components/KioskLoyaltyField";
import { useLoyaltyCard } from "@/hooks/use-loyalty-card";
import { loyaltyRedemption } from "@/lib/loyalty";
import { announcementText, promoLines } from "@/lib/promo";
import { isSimple, useSuggestions } from "@/components/CartSuggestions";
import { UpsellPrompt, upsellTitle, useUpsellOffer } from "@/components/UpsellPrompt";
import type { UpsellOffer } from "@/lib/upsell";
import { assertItemAvailable, isItemAvailable, itemScheduleLabel } from "@/lib/shop";
import { useMenuClock } from "@/hooks/use-menu-clock";
import { Button } from "@/components/ui/button";
import { KioskSwitchDialog } from "@/components/KioskSwitchDialog";
import { KioskReceiptChoice } from "@/components/KioskReceiptChoice";
import { deviceKioskQueue, type KioskPrintQueue, type KioskPrintJob } from "@/lib/kiosk-print-queue";
import type { TicketOrder } from "@/lib/ticket";
import { useLongPress } from "@/hooks/use-long-press";

export const Route = createFileRoute("/$slug/borne")({
  head: () => ({
    meta: [
      { title: "Borne de commande — LC Digitale" },
      { name: "description", content: "Borne de commande tactile en restaurant." },
      { property: "og:title", content: "Borne de commande — LC Digitale" },
      { property: "og:description", content: "Commandez sur place ou à emporter depuis la borne." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PublicGate,
});

type Step = "welcome" | "menu" | "cart" | "upsell" | "pay" | "terminal" | "qr" | "done";
type Mode = "dine_in" | "pickup";

function Kiosk() {
  const euro = useMoney();
  const now = useMenuClock();
  const { restaurant, catalog, lines, add, setQty, clear, count, subtotal, track, resetSession } = useCart();
  const suggestions = useSuggestions(4);
  const kioskPaused = useOrdersPaused(restaurant);
  const send = useServerFn(createKioskOrder);
  const [step, setStep] = useState<Step>("welcome");
  // Écran « Avant de payer » : une seule question par commande, figée à l'ouverture.
  const liveOffer = useUpsellOffer();
  const [offer, setOffer] = useState<UpsellOffer | null>(null);
  const upsellAsked = useRef(false);
  const upsellCount = useRef(0);
  useEffect(() => { if (step === "welcome") { upsellAsked.current = false; setOffer(null); } }, [step]);
  useEffect(() => { if (step === "upsell" && count > upsellCount.current) setStep("pay"); }, [count, step]);
  const toPayment = () => {
    if (liveOffer && !upsellAsked.current && !kioskPaused) { upsellAsked.current = true; upsellCount.current = count; setOffer(liveOffer); setStep("upsell"); }
    else setStep("pay");
  };
  // Commandes créées sur cette borne, conservées jusqu'au choix du client sur l'écran final.
  const tickets = useRef(new Map<number, TicketOrder>());
  const queue = useRef<KioskPrintQueue | null>(null);
  const [printJobs, setPrintJobs] = useState<KioskPrintJob[]>([]);
  const [queueError, setQueueError] = useState<string | null>(null);
  useEffect(() => {
    try {
      const q = deviceKioskQueue(restaurant.slug); queue.current = q;
      const sync = () => setPrintJobs(q.getSnapshot());
      sync(); const unsubscribe = q.subscribe(sync);
      void q.drain().catch(() => setQueueError("Impossible d’enregistrer la file sur cette tablette. Aucune nouvelle impression lancée."));
      return () => { unsubscribe(); queue.current = null; };
    } catch { setQueueError("File locale indisponible sur cette tablette. Vérifiez l’autorisation de stockage avant de réessayer."); }
    return undefined;
  }, [restaurant.slug]);
  const printReceipt = async (n: number, paid: boolean) => {
    const o = tickets.current.get(n); if (!o) return false;
    const q = queue.current;
    const orderId = (o as TicketOrder & { id?: string }).id;
    if (!q || !orderId) { setQueueError("Impossible de conserver ce ticket sur la tablette. Merci de prévenir le personnel."); return false; }
    const cfg = restaurant.config as { customDomains?: string[] } | null;
    try {
      const key = q.enqueue({ orderId, kiosk: { id: kioskId, label: kiosk?.label ?? "" }, order: o, shop: { name: restaurant.name, address: restaurant.address ?? null, phone: restaurant.phone ?? null, slug: restaurant.slug, customDomains: cfg?.customDomains, legal: restaurant.legal }, paid });
      setQueueError(null);
      return await q.retry(key);
    } catch { setQueueError("Ticket non enregistré : le stockage de cette tablette est indisponible. Aucune nouvelle impression lancée."); return false; }
  };
  useEffect(() => { if (step === "cart") track("checkout_started", "Panier borne"); else if (step === "pay") track("checkout_started", "Choix du paiement borne"); else if (step === "welcome") resetSession(); }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  const [mode, setMode] = useState<Mode>("dine_in");
  const [cat, setCat] = useState(catalog.categories[0]?.id ?? "");
  const [excluded, setExcluded] = useState<string[]>([]);
  const [allergyOpen, setAllergyOpen] = useState(false);
  const [item, setItem] = useState<MenuItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ n: number; total: number; pay: string } | null>(null);
  const [warn, setWarn] = useState(false);
  const [promo, setPromo] = useState<{ d: AppliedDiscount | null; code?: string | undefined }>({ d: null });
  const serviceFee = computeServiceFee(restaurant.config.serviceFee, subtotal, "kiosk");
  const loyaltyOn = featuresOf(restaurant.enabled_features).loyalty;
  const [loyaltyToken, setLoyaltyToken] = useState<string | null>(null);
  const { card: loyaltyCard } = useLoyaltyCard(restaurant.slug, loyaltyOn, loyaltyToken);
  const announce = announcementText(restaurant.config);
  const last = useRef(Date.now());
  const checkTerminal = useServerFn(kioskTerminalAvailable);
  const startCard = useServerFn(startKioskCardPayment);
  const pollCard = useServerFn(kioskPaymentStatus);
  const cancelCard = useServerFn(cancelKioskPayment);
  const abandon = useServerFn(abandonKioskOrder);
  const cardOnly = restaurant.config.kiosk?.cardOnly === true;
  const [terminal, setTerminal] = useState(false);
  const loyaltyRed = loyaltyCard ? loyaltyRedemption(loyaltyCard.points, subtotal - (promo.d?.discount ?? 0), loyaltyCard.settings, promo.d?.discount ?? 0, terminal || cardOnly) : null;
  const toPay = Math.round((subtotal - (promo.d?.discount ?? 0) - (loyaltyRed?.discount ?? 0) + serviceFee) * 100) / 100;
  // Identification de la borne (?borne=2, mémorisée sur l'appareil) pour déclencher son propre TPE
  const [kioskId, setKioskId] = useState<string | null>(null);
  useEffect(() => {
    const key = `kiosk-id:${restaurant.slug}`;
    const fromUrl = normalizeKioskId(new URLSearchParams(window.location.search).get("borne"));
    try { if (fromUrl) localStorage.setItem(key, fromUrl); setKioskId(fromUrl ?? normalizeKioskId(localStorage.getItem(key))); } catch { setKioskId(fromUrl); }
  }, [restaurant.slug]);
  // Nom et numéro de la borne active, affichés à l'écran pour la repérer sur place
  const kiosk = kioskIdentity(restaurant.config, kioskId);
  // Désactivation à distance par l’agence : vérifiée au démarrage puis toutes les 20 s (et refusée côté serveur)
  const statusFn = useServerFn(kioskStatus);
  const [access, setAccess] = useState<KioskAccess>("ok");
  useEffect(() => { setAccess(kioskAccess(restaurant.config, kioskId)); }, [restaurant.config, kioskId]);
  useEffect(() => {
    let alive = true;
    const check = () => statusFn({ data: { restaurant: restaurant.slug, kioskId } }).then((r) => { if (alive) setAccess(r.access); }).catch(() => {});
    check(); const t = setInterval(check, 20_000);
    return () => { alive = false; clearInterval(t); };
  }, [statusFn, restaurant.slug, kioskId]);
  // Réglages personnel : appui long sur le logo, la pastille ou l'écran d'accueil.
  const [switchOpen, setSwitchOpen] = useState(false);
  const held = useRef(false);
  const openSwitch = useCallback(() => { held.current = true; setSwitchOpen(true); }, []);
  const pickKiosk = useCallback((id: string | null) => { setKioskId(applyKioskId(restaurant.slug, id)); held.current = false; setSwitchOpen(false); }, [restaurant.slug]);
  const longPress = useLongPress(openSwitch);
  const [pending, setPending] = useState<{ id: string; n: number; total: number; strict?: boolean } | null>(null);
  const [cardState, setCardState] = useState<"pending" | "failed">("pending");
  const checkQr = useServerFn(kioskQrAvailable);
  const startQr = useServerFn(startKioskQrPayment);
  const pollQr = useServerFn(kioskQrStatus);
  const abandonQr = useServerFn(abandonKioskQr);
  const [qrReady, setQrReady] = useState(false);
  const [qr, setQr] = useState<{ id: string; n: number; total: number; img: string; started: number } | null>(null);
  const [qrFailed, setQrFailed] = useState(false);
  const qrOn = restaurant.config.payments?.qr === true && qrReady;
  useEffect(() => { if (restaurant.config.payments?.qr === true) checkQr({ data: { slug: restaurant.slug } }).then((r) => setQrReady(r.available)).catch(() => {}); }, [restaurant.slug, restaurant.config.payments?.qr, checkQr]);
  useEffect(() => {
    if (step !== "qr" || !qr || qrFailed) return;
    const t = setInterval(async () => {
      try {
        const r = await pollQr({ data: { orderId: qr.id } });
        if (r.status === "paid") { track("completed", "Paiement QR validé", qr.id); setResult({ n: qr.n, total: qr.total, pay: "card_paid" }); setQr(null); setStep("done"); }
        else if (r.status === "failed") setQrFailed(true);
      } catch { /* réessai */ }
    }, 2000);
    return () => clearInterval(t);
  }, [step, qr, qrFailed, pollQr]); // eslint-disable-line react-hooks/exhaustive-deps
  const cancelQr = useCallback(async (id: string) => {
    const r = await abandonQr({ data: { orderId: id } }).catch(() => null);
    return r?.status === "paid";
  }, [abandonQr]);
  useEffect(() => { checkTerminal({ data: { slug: restaurant.slug } }).then((r) => setTerminal(r.available)).catch(() => {}); }, [restaurant.slug, checkTerminal]);
  useEffect(() => {
    if (step !== "terminal" || !pending || cardState !== "pending") return;
    const t = setInterval(async () => {
      last.current = Date.now();
      try {
        const r = await pollCard({ data: { orderId: pending.id, kioskId } });
        if (r.status === "paid") { track("completed", "Paiement TPE validé", pending.id); setResult({ n: pending.n, total: pending.total, pay: "card_paid" }); setPending(null); setStep("done"); }
        else if (r.status === "failed") setCardState("failed");
      } catch { /* réessai au prochain tour */ }
    }, 2000);
    return () => clearInterval(t);
  }, [step, pending, cardState, pollCard, kioskId]);

  // Borne : écran toujours allumé et verrouillé (zoom, pull-to-refresh)
  useWakeLock({ always: true });
  useKioskLock();
  const reset = useCallback(() => {
    tickets.current.clear();
    clear(); setItem(null); setResult(null); setError(null); setWarn(false); setPromo({ d: null }); setLoyaltyToken(null);
    setCat(catalog.categories[0]?.id ?? ""); setExcluded([]); setAllergyOpen(false); setStep("welcome");
  }, [clear, catalog]);

  // Remise à zéro après inactivité
  useEffect(() => {
    const touch = () => { last.current = Date.now(); setWarn(false); };
    const evs = ["pointerdown", "keydown", "touchstart", "wheel"] as const;
    evs.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const t = setInterval(() => {
      if (step === "welcome") return;
      if (step === "qr") {
        if (qr && Date.now() - qr.started > 180_000) { const o = qr; setQr(null); void cancelQr(o.id).then((paid) => { if (paid) { setResult({ n: o.n, total: o.total, pay: "card_paid" }); setStep("done"); } else reset(); }); }
        return;
      }
      if (step === "terminal") {
        if (cardState === "failed" && pending && Date.now() - last.current > 60_000) { void abandon({ data: { orderId: pending.id } }).catch(() => {}); setPending(null); reset(); }
        return;
      }
      const action = kioskIdleAction(step, Date.now() - last.current);
      if (action === "reset") reset();
      else if (action === "warn") setWarn(true);
    }, 1000);
    return () => { evs.forEach((e) => window.removeEventListener(e, touch)); clearInterval(t); };
  }, [step, reset, cardState, pending, abandon, qr, cancelQr]);

  // Vide un éventuel panier resté sur la borne au démarrage
  useEffect(() => { clear(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const payQr = async () => {
    setBusy(true); setError(null);
    try {
      const row = await send({ data: { restaurant: restaurant.slug, mode, payment_method: "qr", kiosk_id: kioskId, ...(promo.code ? { promo_code: promo.code } : {}), ...(loyaltyToken ? { loyalty_card: loyaltyToken } : {}), lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, sel: l.sel })) } });
      tickets.current.set(row.order_number, row as unknown as TicketOrder);
      try {
        const { url } = await startQr({ data: { orderId: row.id, origin: window.location.origin } });
        const { default: QRCode } = await import("qrcode");
        const img = await QRCode.toDataURL(url, { width: 520, margin: 1, errorCorrectionLevel: "M" });
        track("payment_pending", "Paiement QR");
        clear(); last.current = Date.now(); setQrFailed(false);
        setQr({ id: row.id, n: row.order_number, total: Number(row.total), img, started: Date.now() }); setStep("qr");
      } catch (e) {
        await cancelQr(row.id);
        throw e;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur, merci de réessayer.");
    } finally { setBusy(false); }
  };

  const pay = async (payment_method: "counter" | "card_terminal") => {
    setBusy(true); setError(null);
    try {
      const row = await send({ data: { restaurant: restaurant.slug, mode, payment_method, kiosk_id: kioskId, ...(promo.code ? { promo_code: promo.code } : {}), ...(loyaltyToken ? { loyalty_card: loyaltyToken } : {}), lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, sel: l.sel })) } });
      tickets.current.set(row.order_number, row as unknown as TicketOrder);
      // Commande retenue par le serveur (Voie B ou cagnotte utilisée) : elle n'existe qu'après paiement carte confirmé.
      const strict = cardOnly || (payment_method === "card_terminal" && row.payment_status === "pending");
      if (payment_method === "card_terminal" && (terminal || strict)) track("payment_pending", "Paiement TPE"); else track("completed", "Commande comptoir validée", row.id);
      clear(); last.current = Date.now();
      if (payment_method === "card_terminal" && (terminal || strict)) {
        try {
          await startCard({ data: { orderId: row.id, kioskId } });
          setPending({ id: row.id, n: row.order_number, total: Number(row.total), strict }); setCardState("pending"); setStep("terminal");
          return;
        } catch {
          if (strict) { await abandon({ data: { orderId: row.id } }).catch(() => {}); throw new Error("Le terminal de paiement ne répond pas. Votre commande n'a pas été envoyée ; merci de réessayer ou de commander au comptoir."); }
          /* terminal indisponible : paiement par carte au comptoir */
        }
      }
      if (payment_method === "card_terminal" && terminal) track("completed", "Carte au comptoir", row.id);
      setResult({ n: row.order_number, total: Number(row.total), pay: payment_method });
      setStep("done");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur, merci de réessayer.");
    } finally { setBusy(false); }
  };

  const baseCat = catalog.categories.find((c) => c.id === cat);
  const category = baseCat && { ...baseCat, items: baseCat.items.filter((i) => safeFor(i, excluded)) };

  return (
    <div className="fixed inset-0 z-50 flex select-none flex-col overflow-hidden bg-background text-foreground touch-manipulation">
      {access !== "ok" && !switchOpen && (
        <div role="alert" {...longPress} className="fixed inset-0 z-[70] flex touch-none flex-col items-center justify-center gap-6 overflow-y-auto bg-background p-10 text-center short:gap-3 short:p-6">
          <BrandLogo src={restaurant.logo_url} name={restaurant.name} className="short:h-20 short:w-20 h-32 w-32 object-contain" />
          <Monitor className="h-16 w-16 text-muted-foreground" />
          <p className="text-5xl font-bold short:text-4xl">Borne temporairement indisponible</p>
          <p className="max-w-2xl text-2xl text-muted-foreground">{access === "disabled" ? "Cette borne a été désactivée." : "Cette borne n’est pas reconnue."} Merci de passer votre commande au comptoir.</p>
          {kiosk && <p className="text-xl text-muted-foreground">{kiosk.text}</p>}
        </div>
      )}
      {step === "welcome" && (
        <div className="absolute right-5 top-5 z-[60]"><ThemeToggle className="h-14 w-14" /></div>
      )}
      {step === "welcome" && kiosk && (
        <div {...longPress} title="Appui long : changer de borne"
          className="absolute left-5 top-5 z-[60] flex touch-none items-center gap-3 rounded-full border border-border bg-card/90 px-6 py-3 text-2xl font-semibold text-muted-foreground short:px-4 short:py-2 short:text-lg">
          <Monitor className="h-7 w-7 text-primary" />{kiosk.text}
        </div>
      )}
      {step === "welcome" && (
        <div role="button" tabIndex={0} {...longPress} className="relative flex touch-none flex-1 cursor-pointer flex-col items-center justify-center gap-10 overflow-hidden p-10 text-center short:gap-[2.2vh] short:px-8 short:py-[3vh]" onClick={() => { if (held.current) { held.current = false; return; } setStep("menu"); }}>
          <RestaurantBanner restaurant={restaurant} />
          <div className="absolute inset-0 bg-background/75" />
          <Button variant="ghost" {...longPress} aria-label="Configurer la borne" title="Appui long : configurer la borne" className="relative h-40 w-40 short:h-[18vh] short:w-[18vh] shrink-0 touch-none select-none p-0 hover:bg-transparent">
            <BrandLogo src={restaurant.logo_url} name={restaurant.name} className="pointer-events-none h-40 w-40 short:h-[18vh] short:w-[18vh] object-contain" />
          </Button>
          <p className="relative max-w-full break-words font-display text-8xl leading-none text-primary short:text-[8vh]">{restaurant.name}</p>
          <p className="relative text-3xl text-foreground short:text-[3.2vh]">Bienvenue !</p>
          {announce && <p className="relative max-w-4xl rounded-2xl bg-accent px-10 py-5 font-display text-4xl text-accent-foreground short:px-6 short:py-2 short:text-[3.5vh]">{announce}</p>}
          <span className="relative animate-pulse rounded-full bg-primary px-14 py-8 font-display text-5xl text-primary-foreground short:px-10 short:py-[2vh] short:text-[5vh]">Touchez pour commander</span>
          <div className="relative mt-6 grid w-full max-w-3xl grid-cols-2 gap-6 short:mt-0 short:gap-4" onClick={(e) => e.stopPropagation()}>
            {([["dine_in", "Sur place", UtensilsCrossed], ["pickup", "À emporter", ShoppingBag]] as const).filter(([m]) => restaurant.config.modes?.[m] !== false).map(([m, label, Icon]) => (
              <button key={m} onClick={() => { if (held.current) return; setMode(m); setStep("menu"); }}
                className="flex flex-col items-center gap-4 rounded-2xl border-2 border-border bg-card p-10 active:border-primary active:bg-primary/15 short:flex-row short:justify-center short:gap-4 short:p-[2.5vh]">
                <Icon className="h-20 w-20 text-primary short:h-[7vh] short:w-[7vh]" />
                <span className="font-display text-5xl short:text-[5vh]">{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {step !== "welcome" && step !== "done" && (
        <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-4 py-3 lg:gap-4 lg:px-6 lg:py-4 short:py-2 short:lg:py-2">
          <button onClick={reset} className="shrink-0 rounded-xl bg-muted px-4 py-4 text-lg font-semibold lg:px-6 lg:text-xl">Annuler</button>
          <div className="flex min-w-0 items-center gap-3 font-display text-3xl text-primary lg:text-4xl">
            <Button variant="ghost" {...longPress} aria-label="Configurer la borne" title="Appui long : configurer la borne" className="h-12 w-12 shrink-0 touch-none select-none p-0 hover:bg-transparent">
              <BrandLogo src={restaurant.logo_url} name={restaurant.name} className="pointer-events-none h-11 w-11 object-contain lg:h-12 lg:w-12" />
            </Button>
            <span className="truncate">{restaurant.name}</span>{kiosk && <span {...longPress} title="Appui long : changer de borne" className="shrink-0 touch-none rounded-full bg-muted px-4 py-2 font-sans text-lg font-semibold text-muted-foreground">{kiosk.text}</span>}
          </div>
          <div className="flex shrink-0 items-center gap-2 lg:gap-3">
            <ThemeToggle className="rounded-xl p-3 lg:p-4" />
            <div className="flex rounded-xl bg-muted p-1 text-lg font-semibold">
              {([["dine_in", "Sur place"], ["pickup", "À emporter"]] as const).map(([m, l]) => (
                <button key={m} onClick={() => setMode(m)} className={cn("whitespace-nowrap rounded-lg px-3 py-3 lg:px-5", mode === m && "bg-primary text-primary-foreground")}>{l}</button>
              ))}
            </div>
          </div>
        </header>
      )}

      {kioskPaused && <OrderingBanners kiosk state={{ restaurant, paused: true, onlineOff: false, showClosed: false }} />}
      {step === "menu" && (
        <div className="flex min-h-0 flex-1">
          <nav lang="fr" className="w-44 shrink-0 lg:w-60 xl:w-72 2xl:w-80 overflow-y-auto border-r border-border p-3">
            <button onClick={() => setAllergyOpen(true)} className={cn("mb-3 flex w-full items-center justify-center gap-2 rounded-xl border-2 px-2 py-4 short:py-3 text-base font-semibold lg:px-4 lg:py-5 lg:text-xl", excluded.length ? "border-primary bg-primary/10 text-primary" : "border-border")}>⚠ Sans allergènes{excluded.length ? ` (${excluded.length})` : ""}</button>
            {catalog.categories.map((c) => (
              <button key={c.id} onClick={() => setCat(c.id)}
                className={cn("mb-2 block w-full rounded-xl px-3 py-4 short:py-3 text-left text-lg font-semibold leading-tight break-words hyphens-auto lg:px-4 lg:py-5 lg:text-xl", c.id === cat ? "bg-primary text-primary-foreground" : "bg-card")}>
                {c.label}
              </button>
            ))}
          </nav>
          <main className="min-h-0 min-w-0 flex-1 overflow-y-auto p-4 lg:p-5">
            <div className="mb-4 flex items-center justify-between gap-4 border-b border-border pb-3">
              <h2 className="font-display text-4xl lg:text-5xl short:lg:text-4xl">{category?.label}</h2>
            </div>
            {category?.note && <p className="mb-4 text-lg text-muted-foreground">{category.note}</p>}
            {excluded.length > 0 && category && !category.items.length && <p className="py-10 text-center text-2xl text-muted-foreground">Aucun plat de cette catégorie sans ces allergènes.</p>}
            <div className="grid grid-cols-2 gap-3 pb-36 short:grid-cols-3 short:pb-28 lg:gap-4 lg:grid-cols-3 short:xl:grid-cols-4 2xl:grid-cols-4 min-[2200px]:grid-cols-5">
              {category?.items.map((it) => (
                <button key={it.id} disabled={kioskPaused} onClick={() => kioskPaused ? undefined : !isItemAvailable(it) || it.options?.length || it.allergens?.length ? setItem(it) : add(it.id, {}, 1)}
                  className="flex min-h-40 min-w-0 flex-col justify-between overflow-hidden rounded-2xl border-2 border-border bg-card p-4 text-left lg:p-5 active:border-primary">
                  {it.image && <img src={it.image} alt={it.name} loading="lazy" className="-mx-4 -mt-4 mb-3 aspect-[4/3] short:aspect-[16/10] w-[calc(100%+2rem)] lg:-mx-5 lg:-mt-5 lg:w-[calc(100%+2.5rem)] max-w-none object-cover" />}
                  <span>
                    <span className="block text-xl font-semibold leading-tight lg:text-2xl short:lg:text-xl">{it.name}</span>
                    {it.desc && <span className="mt-1 line-clamp-2 block text-base text-muted-foreground">{it.desc}</span>}
                    <AllergenBadges ids={it.allergens} className="mt-2" />
                    {it.schedule && <span className="mt-2 block text-base font-semibold text-primary">{now && !isItemAvailable(it, now) ? "Disponible : " : ""}{itemScheduleLabel(it.schedule)}</span>}
                  </span>
                  <span className="mt-3 flex items-center justify-between gap-2">
                    <span className="min-w-0 whitespace-nowrap font-display text-2xl text-primary lg:text-3xl short:lg:text-2xl">{fromPrice(it) != null ? `dès ${euro(fromPrice(it)!)}` : euro(it.price)}</span>
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary lg:h-14 lg:w-14 text-primary-foreground">{now && !isItemAvailable(it, now) ? <span className="text-xs">Horaires</span> : <Plus className="h-8 w-8" />}</span>
                  </span>
                </button>
              ))}
            </div>
          </main>
        </div>
      )}

      {step === "menu" && count > 0 && (
        <button onClick={() => setStep("cart")}
          className="absolute inset-x-4 bottom-4 flex items-center justify-center gap-4 rounded-2xl bg-accent px-6 py-5 font-display text-3xl lg:inset-x-auto lg:bottom-6 lg:right-6 lg:gap-5 lg:px-10 lg:py-6 lg:text-4xl short:py-3 short:lg:py-4 short:lg:text-3xl text-accent-foreground shadow-2xl">
          <ShoppingBag className="h-10 w-10" /> Panier ({count}) · {euro(subtotal)}
        </button>
      )}

      {step === "cart" && (
        <div className="flex min-h-0 flex-1 flex-col p-6 short:p-4">
          <button onClick={() => setStep("menu")} className="mb-4 short:mb-2 short:py-3 flex items-center gap-2 self-start rounded-xl bg-muted px-6 py-4 text-xl font-semibold"><ChevronLeft /> Continuer mes achats</button>
          <h2 className="mb-4 font-display text-6xl short:mb-2 short:text-4xl">Mon panier</h2>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
            {lines.length === 0 && <p className="text-2xl text-muted-foreground">Votre panier est vide.</p>}
            {lines.map((l) => {
              const it = catalog.itemsById[l.itemId];
              if (!it) return null;
              return (
                <div key={l.key} className="flex items-center gap-4 rounded-2xl border border-border bg-card p-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-2xl font-semibold">{it.name}{selectedExtras(it, l.sel).size ? ` — Taille ${selectedExtras(it, l.sel).size!.name}` : ""}</p>
                    {selectionLines(it, l.sel, euro).map((d) => <p key={d} className="text-base text-muted-foreground">{d}</p>)}
                    <p className="text-lg text-primary">{euro(unitPrice(it, l.sel) * l.qty)}</p>
                  </div>
                  <button onClick={() => setQty(l.key, l.qty - 1)} className="flex h-16 w-16 items-center justify-center rounded-xl bg-muted" aria-label="Moins">{l.qty === 1 ? <Trash2 className="h-7 w-7" /> : <Minus className="h-8 w-8" />}</button>
                  <span className="w-12 text-center font-display text-4xl">{l.qty}</span>
                  <button onClick={() => setQty(l.key, l.qty + 1)} className="flex h-16 w-16 items-center justify-center rounded-xl bg-primary text-primary-foreground" aria-label="Plus"><Plus className="h-8 w-8" /></button>
                </div>
              );
            })}
          </div>
          {!kioskPaused && suggestions.length > 0 && lines.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-xl font-semibold text-muted-foreground">Pour accompagner votre commande</p>
              <div className="flex gap-3 overflow-x-auto pb-1">
                {suggestions.map((s) => (
                  <button key={s.id} onClick={() => (isSimple(s) ? add(s.id, {}) : setItem(s))}
                    className="flex w-56 shrink-0 flex-col justify-between gap-3 rounded-2xl border border-border bg-card p-4 text-left active:border-primary">
                    <span className="line-clamp-2 text-xl font-semibold">{s.name}</span>
                    <span className="flex items-center gap-2 text-lg font-semibold text-primary"><Plus className="h-6 w-6" />{isSimple(s) ? euro(s.price) : `Choisir · ${euro(fromPrice(s) ?? s.price)}`}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <button disabled={!count} onClick={toPayment}
            className="mt-6 rounded-2xl bg-accent py-8 font-display text-5xl short:mt-3 short:py-4 short:text-4xl text-accent-foreground disabled:opacity-40">
            Payer · {euro(subtotal)}
          </button>
        </div>
      )}

      {step === "upsell" && offer && (
        <div className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col justify-center gap-8 p-10 short:gap-4 short:p-6">
          <div>
            <p className="text-xl font-semibold text-muted-foreground">Avant de payer</p>
            <h2 className="font-display text-6xl short:text-4xl">{upsellTitle(offer)}</h2>
          </div>
          <UpsellPrompt offer={offer} variant="kiosk" skipLabel={`Non merci, je paie · ${euro(subtotal)}`}
            onPick={(s) => (isSimple(s) ? add(s.id, {}) : setItem(s))}
            onUpgrade={(u) => { setQty(u.key, 0); add(u.itemId, u.sel, u.qty); setStep("pay"); }}
            onSkip={() => setStep("pay")} />
        </div>
      )}

      {step === "pay" && (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-8 overflow-y-auto p-10 short:justify-start short:gap-4 short:p-6">
          <h2 className="font-display text-6xl short:text-4xl">Comment souhaitez-vous payer ?</h2>
          <div className="w-full max-w-2xl">
            <PromoCodeField lines={promoLines(catalog, lines, unitPrice)} large slug={restaurant.slug} subtotal={subtotal} channel="kiosk" mode={mode} onChange={(d, code) => setPromo({ d, code })} />
          </div>
          {loyaltyOn && <div className="w-full max-w-2xl"><KioskLoyaltyField slug={restaurant.slug} token={loyaltyToken} onToken={setLoyaltyToken} summary={!loyaltyCard ? "Carte introuvable" : loyaltyRed ? `Cagnotte utilisée : -${euro(loyaltyRed.discount)}` : `Cagnotte : ${euro(loyaltyCard.value)} (${loyaltyCard.points} pts)`} /></div>}
          {promo.d && <p className="text-2xl text-primary">{promo.d.label} : -{euro(promo.d.discount)}</p>}
          {serviceFee > 0 && <p className="text-2xl">{serviceFeeLabel(restaurant.config.serviceFee)} : {euro(serviceFee)}</p>}
          <p className="text-3xl">Total : <span className="font-display text-primary">{euro(toPay)}</span></p>
          {loyaltyRed && <p className="text-xl text-muted-foreground">Cagnotte fidélité appliquée uniquement avec la carte bancaire, sur le terminal de la borne.</p>}
          {loyaltyCard && !loyaltyRed && !(terminal || cardOnly) && <p className="text-xl text-muted-foreground">La cagnotte fidélité s'utilise avec un paiement par carte bancaire en ligne.</p>}
          <div className="grid w-full max-w-4xl grid-cols-2 gap-6">
            {!cardOnly && restaurant.config.payments?.counter !== false && featuresOf(restaurant.enabled_features).borne_cash_payment && <button disabled={busy} onClick={() => pay("counter")} className="flex flex-col items-center gap-4 rounded-2xl border-2 border-border bg-card p-10 short:p-5 active:border-primary disabled:opacity-50">
              <Banknote className="short:h-12 short:w-12 h-20 w-20 text-primary" />
              <span className="font-display text-4xl short:text-3xl">Payer au comptoir</span>
              <span className="text-lg text-muted-foreground">Espèces · Tickets resto</span>
              {loyaltyRed && <span className="text-base text-muted-foreground">Sans la cagnotte fidélité · {euro(Math.round((toPay + loyaltyRed.discount) * 100) / 100)}</span>}
            </button>}
            {(cardOnly || restaurant.config.payments?.card_terminal !== false) && <button disabled={busy} onClick={() => pay("card_terminal")} className="flex flex-col items-center gap-4 rounded-2xl border-2 border-border bg-card p-10 short:p-5 active:border-primary disabled:opacity-50">
              <CreditCard className="short:h-12 short:w-12 h-20 w-20 text-primary" />
              <span className="font-display text-4xl short:text-3xl">Carte bancaire</span>
              <span className="text-lg text-muted-foreground">{terminal || cardOnly ? "Sur le terminal de la borne" : "Sur le terminal au comptoir"}</span>
            </button>}
            {qrOn && <button disabled={busy} onClick={payQr} className="flex flex-col items-center gap-4 rounded-2xl border-2 border-border bg-card p-10 short:p-5 active:border-primary disabled:opacity-50">
              <QrCode className="short:h-12 short:w-12 h-20 w-20 text-primary" />
              <span className="font-display text-4xl short:text-3xl">QR code</span>
              <span className="text-lg text-muted-foreground">Payez avec votre téléphone · Carte, Apple Pay, Google Pay</span>
              {loyaltyRed && <span className="text-base text-muted-foreground">Sans la cagnotte fidélité · {euro(Math.round((toPay + loyaltyRed.discount) * 100) / 100)}</span>}
            </button>}
          </div>
          {cardOnly && <p className="text-xl text-muted-foreground">Paiement par carte bancaire uniquement · Espèces, chèques et tickets restaurant papier non acceptés sur cette borne</p>}
          {error && <p className="text-2xl text-destructive">{error}</p>}
          <button onClick={() => setStep("cart")} className="rounded-xl bg-muted px-8 py-5 text-xl font-semibold">Retour au panier</button>
        </div>
      )}

      {step === "qr" && qr && (
        <div role="dialog" aria-modal="true" aria-live="polite" className="flex flex-1 flex-col items-center justify-center gap-6 p-10 text-center">
          {!qrFailed ? (<>
            <p className="font-display text-6xl">Scannez pour payer</p>
            <p className="text-2xl text-muted-foreground">Ouvrez l'appareil photo de votre téléphone et visez le QR code</p>
            <img src={qr.img} alt="QR code de paiement" className="h-[26rem] w-[26rem] rounded-2xl bg-card p-4" />
            <p className="text-4xl">{euro(qr.total)} · Commande n° {qr.n}</p>
            <p className="animate-pulse text-xl text-primary">En attente du paiement… la commande partira en cuisine automatiquement.</p>
          </>) : (<>
            <QrCode className="h-28 w-28 text-destructive" />
            <p className="font-display text-6xl">Paiement non abouti</p>
            <p className="text-2xl text-muted-foreground">Votre commande n'a pas été envoyée en cuisine.</p>
          </>)}
          <button onClick={async () => { const o = qr; setQr(null); const paid = await cancelQr(o.id); if (paid) { setResult({ n: o.n, total: o.total, pay: "card_paid" }); setStep("done"); } else reset(); }}
            className="rounded-xl bg-muted px-8 py-5 text-xl font-semibold">{qrFailed ? "Retour à l'accueil" : "Annuler la commande"}</button>
        </div>
      )}

      {step === "terminal" && pending && (
        <div role="dialog" aria-modal="true" aria-live="polite" className="flex flex-1 flex-col items-center justify-center gap-8 p-10 text-center">
          <CreditCard className={cardState === "pending" ? "h-28 w-28 animate-pulse text-primary" : "h-28 w-28 text-destructive"} />
          <p className="font-display text-6xl">{cardState === "pending" ? "Veuillez suivre les instructions sur le lecteur de carte" : "Paiement refusé ou annulé"}</p>
          <p className="text-4xl">{euro(pending.total)}</p>
          {kiosk && <p className="text-2xl text-muted-foreground">{kiosk.text}</p>}
          {cardState === "pending" ? (
            <button onClick={async () => { try { await cancelCard({ data: { orderId: pending.id, kioskId } }); } catch { /* ignore */ } setCardState("failed"); }}
              className="rounded-xl bg-muted px-8 py-5 text-xl font-semibold">Annuler le paiement</button>
          ) : (
            <div className="flex flex-wrap justify-center gap-4">
              <button onClick={async () => { try { await startCard({ data: { orderId: pending.id } }); setCardState("pending"); } catch { /* ignore */ } }}
                className="rounded-xl bg-primary px-8 py-5 text-xl font-semibold text-primary-foreground">Réessayer</button>
              {cardOnly || pending.strict ? (
                <button onClick={async () => { await abandon({ data: { orderId: pending.id } }).catch(() => {}); setPending(null); reset(); }}
                  className="rounded-xl bg-muted px-8 py-5 text-xl font-semibold">Abandonner la commande</button>
              ) : (
              <button onClick={() => { setResult({ n: pending.n, total: pending.total, pay: "card_terminal" }); setPending(null); setStep("done"); }}
                className="rounded-xl bg-muted px-8 py-5 text-xl font-semibold">Payer au comptoir</button>
              )}
            </div>
          )}
        </div>
      )}

      {step === "done" && result && (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-5 overflow-y-auto p-8 text-center">
          <Check className="h-20 w-20 shrink-0 text-primary" />
          <p className="text-4xl">Merci ! Votre numéro de commande</p>
          <p className="font-display text-[clamp(7rem,20vh,12rem)] leading-none text-primary">{result.n}</p>
          <p className="text-3xl">{mode === "dine_in" ? "Sur place" : "À emporter"} · {euro(result.total)}</p>
          {kiosk && <p className="text-xl text-muted-foreground">{kiosk.text}</p>}
          <p className="max-w-3xl text-2xl text-muted-foreground">
            {result.pay === "card_paid" ? "Paiement accepté." : result.pay === "counter" ? "Présentez-vous au comptoir pour régler (espèces ou tickets resto)." : "Présentez-vous au comptoir pour régler par carte."} Nous appellerons votre numéro dès que c'est prêt.
          </p>
          <KioskReceiptChoice onPrint={() => printReceipt(result.n, result.pay === "card_paid")} onFinish={reset} />
        </div>
      )}

      {allergyOpen && (
        <div className="absolute inset-0 z-40 flex flex-col bg-background p-8 short:p-5">
          <p className="font-display text-5xl short:text-4xl">Masquer les plats contenant…</p>
          <p className="mt-2 text-xl text-muted-foreground">Touchez vos allergènes : seuls les plats compatibles resteront affichés.</p>
          <div className="mt-8 short:mt-4 min-h-0 flex-1 overflow-y-auto"><AllergenPicker value={excluded} onChange={setExcluded} size="lg" /></div>
          <div className="flex gap-4">
            <button onClick={() => setExcluded([])} className="flex-1 rounded-2xl bg-muted py-6 short:py-4 text-2xl font-semibold">Tout réafficher</button>
            <button onClick={() => setAllergyOpen(false)} className="flex-1 rounded-2xl bg-primary py-6 short:py-4 text-2xl font-semibold text-primary-foreground">Voir les plats</button>
          </div>
        </div>
      )}
      {item && <KioskItem item={item} image={itemImage(item, catalog.categories)?.src} onClose={() => setItem(null)} onAdd={(sel, q) => { add(item.id, sel, q); setItem(null); }} />}

      {switchOpen && <KioskSwitchDialog restaurantId={restaurant.id} config={restaurant.config} current={kioskId} shop={{ name: restaurant.name, address: restaurant.address ?? null, phone: restaurant.phone ?? null, slug: restaurant.slug }} printQueue={{ jobs: printJobs, error: queueError, onRetry: (key) => { void queue.current?.retry(key).catch(() => setQueueError("Impossible d’enregistrer la relance sur cette tablette.")); } }} resetDisabled={busy || step === "terminal" || step === "qr"} onReset={() => {
        try { clearKioskDevice(localStorage, restaurant.slug); clear(); window.location.replace("/borne"); }
        catch { setQueueError("Impossible d’oublier la configuration sur cette tablette."); }
      }} onPick={pickKiosk} onClose={() => { held.current = false; setSwitchOpen(false); }} />}
      {warn && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-background/80">
          <div className="rounded-2xl border border-border bg-card p-12 text-center">
            <p className="font-display text-5xl">Êtes-vous toujours là ?</p>
            <p className="mt-4 text-2xl text-muted-foreground">Touchez l'écran pour continuer votre commande.</p>
          </div>
        </div>
      )}
    </div>
  );
}

function KioskItem({ item, image, onClose, onAdd }: { item: MenuItem; image: string | undefined; onClose: () => void; onAdd: (sel: Selections, qty: number) => void }) {
  const euro = useMoney();
  const now = useMenuClock();
  const unavailable = !!now && !isItemAvailable(item, now);
  const [sel, setSel] = useState<Selections>({});
  const [qty, setQ] = useState(1);
  const [step, setStep] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const groups = activeGroups(item, sel);
  const stepped = !!item.builder;
  const visible = stepped ? groups.slice(step, step + 1) : groups;
  const isLast = !stepped || step === groups.length - 1;
  const price = unitPrice(item, sel);
  const toggle = (g: OptionGroup, id: string) => setSel((p) => {
    const cur = p[g.id] ?? [];
    if (g.kind === "size") return Object.fromEntries([...Object.entries(p).filter(([k]) => !(item.options ?? []).find((x) => x.id === k)?.forSize), [g.id, [id]]]);
    if (g.max === 1) return { ...p, [g.id]: [id] };
    if (cur.includes(id)) return p;
    return { ...p, [g.id]: adjustChoice(g.max, cur, id, 1) };
  });
  const adjust = (g: OptionGroup, id: string, delta: 1 | -1) => setSel((p) => ({ ...p, [g.id]: adjustChoice(g.max, p[g.id] ?? [], id, delta) }));
  const submit = () => { try { assertItemAvailable(item); } catch (e) { setErr(e instanceof Error ? e.message : "Plat indisponible"); return; } const e = validateSelections(item, sel); if (e) setErr(e); else onAdd(sel, qty); };
  const removable = removableChoices(item);
  const removed = sel[REMOVE_KEY] ?? [];
  const toggleRemove = (id: string) => setSel((p) => { const cur = p[REMOVE_KEY] ?? []; return { ...p, [REMOVE_KEY]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] }; });

  return (
    <div className="absolute inset-0 z-40 flex flex-col bg-background">
      <div className="flex items-center justify-between border-b border-border px-6 py-4 short:py-2">
        <button onClick={stepped && step > 0 ? () => setStep(step - 1) : onClose} className="flex items-center gap-2 rounded-xl bg-muted px-6 py-4 short:py-3 text-xl font-semibold"><ChevronLeft /> Retour</button>
        <p className="min-w-0 truncate px-4 font-display text-4xl short:text-3xl">{item.name}</p>
        <span className="w-32" />
      </div>
      {item.schedule && <p role="status" className="px-6 py-3 text-xl font-semibold text-primary">{unavailable ? "Indisponible actuellement. Disponible : " : "Disponible : "}{itemScheduleLabel(item.schedule)} (heure de Paris)</p>}
      {stepped && <div className="flex gap-2 px-6 pt-4">{groups.map((g, i) => <div key={g.id} className={cn("h-2 flex-1 rounded-full", i <= step ? "bg-primary" : "bg-muted")} />)}</div>}
      <div className="min-h-0 flex-1 space-y-8 overflow-y-auto p-6 short:space-y-5 short:px-8 short:py-4">
        {image && <div className="flex items-center gap-4"><img src={image} alt={`Illustration pour ${item.name}`} loading="lazy" width={1024} height={768} className="h-32 w-44 short:h-24 short:w-32 rounded-md object-cover" />{!item.image && <span className="text-base text-muted-foreground">Photo d’illustration</span>}</div>}
        <div className="rounded-2xl border-2 border-border p-5 short:p-3"><AllergenInfo ids={item.allergens} size="lg" /></div>
        {visible.map((g) => {
          const picked = sel[g.id] ?? [];
          const extra = groupCost(g, picked);
          return (
            <section key={g.id}>
              <div className="mb-3 flex items-baseline justify-between">
                <h3 className="text-3xl font-semibold short:text-2xl">{g.label}</h3>
                <span className="text-lg text-muted-foreground">{g.min === g.max ? `${g.min} choix` : `${g.min ? `min ${g.min} · ` : ""}max ${g.max}`}{g.included !== undefined && g.extraPrice ? ` · ${g.included} compris, +${euro(g.extraPrice)} le supplément` : ""}{extra > 0 ? ` · +${euro(extra)}` : ""}</span>
              </div>
              <div className="grid grid-cols-3 gap-3 short:grid-cols-4">
                {g.choices.map((c) => {
                  const on = picked.includes(c.id);
                  const count = picked.filter((x) => x === c.id).length;
                  const multi = g.kind !== "size" && g.max > 1;
                  return (
                    <div key={c.id} className="flex flex-col gap-2">
                    <button onClick={() => toggle(g, c.id)} disabled={c.soldOut} role={g.kind === "size" ? "radio" : "checkbox"} aria-checked={on}
                      className={cn("flex min-h-24 short:min-h-20 items-center justify-between gap-2 rounded-xl border-2 px-4 py-4 text-left text-xl disabled:opacity-50", on ? "border-primary bg-primary/15" : "border-border bg-card")}>
                      <span>{c.label}{c.soldOut ? <span className="block text-base text-destructive">Épuisé</span> : g.kind === "size" ? <span className="block text-base text-primary">{euro(c.price ?? 0)}</span> : c.price ? <span className="block text-base text-primary">+{euro(c.price)}</span> : null}</span>
                      {on && (multi ? <span className="shrink-0 rounded-full bg-primary px-3 py-1 text-lg font-bold text-primary-foreground">x{count}</span> : <Check className="h-7 w-7 shrink-0 text-primary" />)}
                    </button>
                    {multi && on && (
                      <div className="flex items-center justify-between rounded-xl border-2 border-primary/40">
                        <button aria-label={`Retirer un ${c.label}`} onClick={() => adjust(g, c.id, -1)} className="min-h-16 flex-1 text-3xl font-bold">−</button>
                        <span className="text-2xl font-semibold" aria-live="polite">{count}</span>
                        <button aria-label={`Ajouter un ${c.label}`} disabled={picked.length >= g.max} onClick={() => adjust(g, c.id, 1)} className="min-h-16 flex-1 text-3xl font-bold disabled:opacity-30">+</button>
                      </div>
                    )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
        {removable.length > 0 && (!stepped || isLast) && (
          <section>
            <div className="mb-3 flex items-baseline justify-between">
              <h3 className="text-3xl font-semibold short:text-2xl">Retirer un ingrédient</h3>
              <span className="text-lg text-muted-foreground">optionnel · le reste du plat n'est pas modifiable</span>
            </div>
            <div className="grid grid-cols-3 gap-3 short:grid-cols-4">
              {removable.map((c) => {
                const on = removed.includes(c.id);
                return (
                  <button key={c.id} onClick={() => toggleRemove(c.id)} aria-pressed={on}
                    className={cn("flex min-h-24 short:min-h-20 items-center justify-between gap-2 rounded-xl border-2 px-4 py-4 text-left text-xl", on ? "border-destructive bg-destructive/15 line-through" : "border-border bg-card")}>
                    <span>{on ? `Sans ${c.label}` : c.label}</span>
                    {on && <Check className="h-7 w-7 shrink-0 text-destructive" />}
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
      {err && <p className="px-6 text-xl text-destructive">{err}</p>}
      <div className="flex items-center justify-between gap-4 border-t border-border p-6 short:px-8 short:py-3">
        <div className="flex items-center gap-3">
          <button onClick={() => setQ(Math.max(1, qty - 1))} className="flex h-16 w-16 items-center justify-center rounded-xl bg-muted" aria-label="Moins"><Minus className="h-8 w-8" /></button>
          <span className="w-12 text-center font-display text-4xl">{qty}</span>
          <button onClick={() => setQ(qty + 1)} className="flex h-16 w-16 items-center justify-center rounded-xl bg-muted" aria-label="Plus"><Plus className="h-8 w-8" /></button>
        </div>
        {unavailable || isLast ? (
          <Button disabled={unavailable} onClick={submit} className="h-auto rounded-2xl px-12 py-6 short:py-4 short:text-3xl font-display text-4xl">{unavailable ? "Hors créneau" : `Ajouter · ${euro(price * qty)}`}</Button>
        ) : (
          <button disabled={(sel[groups[step]!.id] ?? []).length < groups[step]!.min} onClick={() => { setErr(null); setStep(step + 1); }}
            className="rounded-2xl bg-primary px-12 py-6 short:py-4 short:text-3xl font-display text-4xl text-primary-foreground disabled:opacity-40">Suivant · {euro(price)}</button>
        )}
      </div>
    </div>
  );
}

function PublicGate() {
  const { restaurant } = useCart();
  return featuresOf(restaurant.enabled_features).borne ? <Kiosk /> : <FeatureOff feature="borne" public />;
}
