import { startOfTodayIso } from "@/lib/kitchen-overview";
import { posEnabled } from "@/lib/pos-register";
import { canSeeDisplayScreens, canSeeLoyalty } from "@/lib/restaurant-sections";
import type { LegalInfo } from "@/lib/legal";
import { useRestaurantFeatures } from "@/hooks/use-restaurant-features";
import { FeatureGate } from "@/components/FeatureGate";
import { createFileRoute, Link, Navigate, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { applyOutbox, enqueueChange, flushOutbox, isNetworkError, loadSnapshot, readOutbox, saveSnapshot, type StatusChange } from "@/lib/kitchen-offline";
import { canMarkNoShow, deliveryStatusPatch, startKitchenReminder, type DeliveryStep } from "@/lib/kitchen-status";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { EMPTY_OPTIONS, loadOptionData } from "@/lib/menu-options";
import { AlertTriangle, ArrowLeft, ArrowRight, Bell, BellOff, Bike, Check, ChefHat, Clock, Lock, LogOut, Maximize, Minimize, MoonStar, PanelTopClose, PanelTopOpen, Phone, Printer, Settings, History, ShoppingBag, Store, Sun, Users, Volume2, VolumeX, WifiOff } from "lucide-react";
import { useKitchenFullscreen } from "@/hooks/use-kitchen-fullscreen";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { nativeKitchen } from "@/lib/native-kitchen";
import { useKioskLock } from "@/hooks/use-kiosk-lock";
import { ticketOptions, printTickets, printingDefaults, printingFields, autoPrintKinds, autoPrintLabel, useTicketWidth, type PrintingConfig, type TicketKind } from "@/lib/ticket";
import { KitchenAccessGate } from "@/components/KitchenAccessGate";
import { PrinterSetup } from "@/components/PrinterSetup";
import { StockDialog } from "@/components/StockDialog";
import { issueInvoice } from "@/lib/invoice.functions";
import { notifyOrderStatus } from "@/lib/push.functions";
import { DriverSelect, useDrivers } from "@/components/DriverSelect";
import { FileText } from "lucide-react";
import { RefundBadge, RefundButton } from "@/components/RefundButton";
import { PosSyncStatus } from "@/components/PosSyncStatus";
import { retryPosSync } from "@/lib/pos.functions";
import { toast } from "sonner";
import { hasAcceptanceDeadline } from "@/lib/order-acceptance";
import { AcceptCountdown } from "@/components/AcceptCountdown";
import { checkStaffOrderDeadline } from "@/lib/order-deadline.functions";
import { acceptPreauthOrder, releasePreauthOrder } from "@/lib/preauth.functions";
import { supabase } from "@/integrations/supabase/client";
import { useStaff } from "@/hooks/use-staff";
import { Button } from "@/components/ui/button";
import { allergenLabel } from "@/lib/allergens";
import { currencyOf, formatMoney } from "@/lib/money";
import { fmtTime, timingOf, type Restaurant } from "@/lib/shop";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/lib/brand";
import { ThemeToggle } from "@/lib/theme";
import { OrdersPausedToggle } from "@/components/OrdersPausedToggle";
import { TicketPreviewDialog } from "@/components/TicketPreviewDialog";
import { KitchenHistory } from "@/components/KitchenHistory";
import { KitchenDeliveryInfo } from "@/components/KitchenDeliveryInfo";
import { orderSoundOf, playOrderSound } from "@/lib/order-sound";
import { useLiveRestaurant } from "@/hooks/use-orders-paused";
import { KitchenAutoPrintClaims, shouldAutoPrint } from "@/lib/kitchen-print-trigger";

export const Route = createFileRoute("/_authenticated/espace/$slug/")({
  head: () => ({
    meta: [
      { title: "Écran cuisine — LC Digitale" },
      { name: "description", content: "Écran cuisine des commandes en temps réel." },
      { property: "og:title", content: "Écran cuisine — LC Digitale" },
      { property: "og:description", content: "Commandes en temps réel." },
      { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Gated,
});

type Order = {
  currency?: import("@/lib/money").Currency;
  is_test?: boolean;
  id: string; order_number: number; customer_name: string; phone: string; mode: string; address: string | null; city: string | null;
  postal_code?: string | null; delivery_lat?: number | null; delivery_lng?: number | null; zone_name?: string | null;
  slot: string; items: { name: string; qty: number; details: string[]; allergens?: string[]; size?: { name: string }; selected_options?: { id: string; name: string; price: number; group?: string }[] }[]; notes: string | null; total: number;
  payment_method: string; payment_status?: string; status: string; source?: string; created_at: string; accept_deadline?: string | null; missed_at?: string | null; table_label?: string | null; room_label?: string | null; asap?: boolean; driver_id?: string | null; courier_status?: string | null;
};

type PrintLog = { id: string; kinds: string; status: string; reprint: boolean; auto: boolean; created_at: string };
const kindLabel = (k: string) => k.split(",").map((x) => (x === "kitchen" ? "cuisine" : "caisse")).join(" + ");

const COLS = [
  { s: "new", label: "Nouvelles", next: "accepted", action: "Accepter" },
  { s: "accepted", label: "En préparation", next: "ready", action: "Prête" },
  { s: "ready", label: "Prêtes", next: "done", action: "Terminée" },
] as const;

function Kitchen({ onLock, pinEnabled }: { onLock: () => void; pinEnabled: boolean }) {
  const { slug } = Route.useParams();
  const { loading, user, restaurants } = useStaff();
  const restaurant = restaurants.find((r) => r.slug === slug);
  const liveSound = useLiveRestaurant({ id: restaurant?.id ?? "", config: (restaurant?.config ?? {}) as Restaurant["config"] });
  const ringRef = useRef(orderSoundOf(liveSound.config));
  ringRef.current = orderSoundOf(liveSound.config);
  const beep = (ctx: AudioContext) => playOrderSound(ctx, ringRef.current);
  const euro = (n: number) => formatMoney(n, currencyOf({ config: restaurant?.config as { currency?: string } | null }));
  const isStaff = !!restaurant;
  const isAdmin = restaurant?.role === "agency" || restaurant?.role === "manager";
  const rid = restaurant?.id;
  const { data: deliveryConfig } = useQuery({
    queryKey: ["kitchen-delivery-config", rid],
    queryFn: async () => {
      const { data, error } = await supabase.from("restaurants").select("delivery").eq("id", rid ?? "").maybeSingle();
      if (error) throw error;
      return data?.delivery as Restaurant["delivery"] | null;
    },
    enabled: !!rid, staleTime: 15 * 60 * 1000,
  });
  const queryClient = useQueryClient();
  const ticketOptionQuery = {
    queryKey: ["ticket-option-data", rid],
    queryFn: () => rid ? loadOptionData(supabase, rid) : Promise.resolve(EMPTY_OPTIONS),
    staleTime: 15 * 60 * 1000,
  };
  const { data: ticketOptionData } = useQuery({ ...ticketOptionQuery, enabled: !!rid });
  // Mentions légales et taux de TVA par défaut imprimés sur le ticket client.
  const { data: ticketLegal } = useQuery({
    queryKey: ["ticket-legal", rid],
    queryFn: async () => { const { data } = await supabase.from("restaurants").select("legal").eq("id", rid ?? "").maybeSingle(); return ((data?.legal ?? {}) as LegalInfo); },
    enabled: !!rid, staleTime: 15 * 60 * 1000,
  });
  const ticketVatShop = { vatRate: ticketLegal?.vatRate ?? null, legal: ticketLegal ?? null };
  const feat = useRestaurantFeatures(rid).features;
  const showPos = isAdmin && posEnabled({ config: restaurant?.config, enabled_features: feat });
  const posSync = useServerFn(retryPosSync);
  const navigate = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [moving, setMoving] = useState<string | null>(null);
  const printingBase = printingDefaults((liveSound.config as { printing?: Partial<PrintingConfig> } | null)?.printing);
  const [deviceWidth, setDeviceWidth] = useTicketWidth(printingBase.width);
  // Mode rush : force l'impression auto du ticket de caisse sur cet appareil (mémorisé localement).
  const rushKey = `lc-rush-receipt:${slug}`;
  const [rush, setRush] = useState(false);
  useEffect(() => { try { setRush(localStorage.getItem(rushKey) === "1"); } catch { /* stockage indisponible */ } }, [rushKey]);
  const toggleRush = () => setRush((v) => { const n = !v; try { if (n) localStorage.setItem(rushKey, "1"); else localStorage.removeItem(rushKey); } catch { /* ignore */ } toast.success(n ? "Mode rush activé : ticket de caisse imprimé automatiquement" : "Mode rush désactivé"); return n; });
  const printing = { ...printingBase, width: deviceWidth, ...(rush ? { autoReceipt: true, auto: true } : {}) };
  const [printState, setPrintState] = useState<Record<string, "ok" | "failed">>({});
  const [logs, setLogs] = useState<Record<string, PrintLog[]>>({});
  const [openLog, setOpenLog] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ order: Order; kinds: TicketKind[] } | null>(null);
  const doPrint = useCallback(async (o: Order, kinds: TicketKind[], auto = false) => {
    const optionData = rid ? await queryClient.ensureQueryData(ticketOptionQuery).catch(() => ticketOptionData) : ticketOptionData;
    const shop = { name: restaurant?.name ?? "", address: restaurant?.address ?? null, phone: restaurant?.phone ?? null, slug, customDomains: (restaurant?.config as Restaurant["config"] | null)?.customDomains, optionData, origin: deliveryConfig?.origin, ...ticketVatShop };
    const ok = await printTickets(o, kinds, shop, printing.width, printingFields(printing));
    setPrintState((p) => ({ ...p, [o.id]: ok ? "ok" : "failed" }));
    if (rid) {
      const reprint = (logs[o.id] ?? []).length > 0;
      const { data: row } = await supabase.from("order_print_logs")
        .insert({ order_id: o.id, restaurant_id: rid, kinds: kinds.join(","), status: ok ? "ok" : "failed", reprint, auto })
        .select("id, kinds, status, reprint, auto, created_at").single();
      // Hors-ligne : le journal est conservé localement pour rester visible
      const entry = (row as PrintLog | null) ?? { id: `local-${Date.now()}`, kinds: kinds.join(","), status: ok ? "ok" : "failed", reprint, auto, created_at: new Date().toISOString() };
      setLogs((p) => ({ ...p, [o.id]: [...(p[o.id] ?? []), entry] }));
    }
    if (!ok) toast.error(`Impression du ticket n° ${o.order_number} échouée`);
  }, [restaurant, rid, logs, printing.width, printing.kitchen, printing.textSize, printing.font, slug, ticketOptionData, queryClient, ticketLegal, deliveryConfig?.origin]);
  const printRef = useRef({ printing, doPrint }); printRef.current = { printing, doPrint };
  const autoClaims = useRef({ rid, claims: new KitchenAutoPrintClaims() });
  if (autoClaims.current.rid !== rid) autoClaims.current = { rid, claims: new KitchenAutoPrintClaims() };
  const autoPrint = useCallback((o: Order, event: "arrival" | "acceptance") => {
    const current = printRef.current;
    if (!shouldAutoPrint(current.printing.trigger, event, o.status)) return;
    const kinds = autoClaims.current.claims.take(o.id, autoPrintKinds(current.printing));
    if (kinds.length) void current.doPrint(o, kinds, true);
  }, []);
  const [sound, setSound] = useState(false);
  const [started, setStarted] = useState(false);
  const [serviceMode, setServiceMode] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const { fullscreen, busy: fullscreenBusy, helpOpen, setHelpOpen, toggleFullscreen } = useKitchenFullscreen();
  const wake = useWakeLock();
  useKioskLock();
  const soundRef = useRef(false); soundRef.current = sound;
  const [acceptFor, setAcceptFor] = useState<Order | null>(null);
  const [customMinutes, setCustomMinutes] = useState("");
  const timing = timingOf({ config: (restaurant?.config ?? {}) as Restaurant["config"] });
  const audio = useRef<AudioContext | null>(null);

  useEffect(() => { if (!loading && !user) navigate({ to: "/connexion" }); }, [loading, user, navigate]);

  const load = useCallback(async () => {
    const pageSize = 1000;
    const data: unknown[] = [];
    for (let from = 0;; from += pageSize) {
      const { data: page, error } = await supabase.from("orders").select("*").eq("restaurant_id", rid ?? "")
        .gte("created_at", startOfTodayIso()).order("slot").order("id").range(from, from + pageSize - 1);
      if (error || !page) return; // coupure : on garde l'instantané local complet
      data.push(...page);
      if (page.length < pageSize) break;
    }
    const list = (data as Order[]).filter((o) => o.status !== "awaiting_payment");
    setOrders(rid ? applyOutbox(list, readOutbox(localStorage, rid)) : list);
    const ids = list.map((o) => o.id);
    if (ids.length) {
      const m: Record<string, PrintLog[]> = {};
      for (let start = 0; start < ids.length; start += 500) {
        const { data: l, error } = await supabase.from("order_print_logs").select("id, order_id, kinds, status, reprint, auto, created_at")
          .in("order_id", ids.slice(start, start + 500)).order("created_at");
        if (error) return;
        (l ?? []).forEach((x) => { (m[x.order_id] ??= []).push(x as PrintLog); });
      }
      setLogs(m);
    }
  }, [rid]);

  const ordersRef = useRef<Order[]>([]);
  const deferred = useRef(new Set<string>());
  ordersRef.current = orders;
  const drivers = useDrivers(rid);
  // ── Mode hors-ligne : instantané local, état réseau et canal temps réel, file de synchronisation
  const [online, setOnline] = useState(true);
  const [live, setLive] = useState(true);
  const [queued, setQueued] = useState(0);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  useEffect(() => {
    if (!rid) return;
    const snap = loadSnapshot<Order, PrintLog>(localStorage, rid);
    if (snap) { setOrders((cur) => (cur.length ? cur : applyOutbox(snap.orders, readOutbox(localStorage, rid)))); setLogs((cur) => (Object.keys(cur).length ? cur : snap.logs)); setSavedAt(snap.savedAt); }
    setQueued(readOutbox(localStorage, rid).length);
  }, [rid]);
  useEffect(() => {
    if (!rid || !orders.length) return;
    saveSnapshot(localStorage, rid, orders, logs);
    setSavedAt(new Date().toISOString());
  }, [rid, orders, logs]);
  const sync = useCallback(async () => {
    if (!rid || !navigator.onLine) return;
    const res = await flushOutbox(localStorage, rid, async (c) => {
      let update = supabase.from("orders").update({ status: c.status, ...(c.slot ? { slot: c.slot } : {}), ...(c.courier_status ? { courier_status: c.courier_status, courier_at: c.courier_at ?? c.at } : {}), updated_at: new Date().toISOString() }).eq("id", c.orderId).eq("restaurant_id", rid);
      if (c.courier_status) update = update.eq("mode", "delivery").eq("status", "ready").or("courier_status.is.null,courier_status.in.(assigned,en_route)");
      const { data: rows, error } = await update.select("*");
      const saved = rows?.[0];
      if (!error && saved) {
        if (c.status === "accepted") autoPrint(saved as unknown as Order, "acceptance");
        if (c.status === "new") autoPrint(saved as unknown as Order, "arrival");
        notifyRef.current({ data: { orderId: c.orderId, origin: window.location.origin } }).catch(() => {}); return "ok";
      }
      if (!error) return "rejected";
      return isNetworkError(error) ? "network" : "rejected";
    });
    setQueued(res.remaining);
    if (res.sent) toast.success(`${res.sent} changement${res.sent > 1 ? "s" : ""} synchronisé${res.sent > 1 ? "s" : ""}`);
    if (res.rejected) toast.error(`${res.rejected} changement${res.rejected > 1 ? "s" : ""} refusé${res.rejected > 1 ? "s" : ""} par le serveur`);
    await load();
  }, [rid, load, autoPrint]);
  useEffect(() => {
    setOnline(navigator.onLine);
    const up = () => { setOnline(true); void sync(); };
    const down = () => setOnline(false);
    window.addEventListener("online", up); window.addEventListener("offline", down);
    return () => { window.removeEventListener("online", up); window.removeEventListener("offline", down); };
  }, [sync]);
  const syncRef = useRef(sync); syncRef.current = sync;

  useEffect(() => {
    if (!isStaff || !rid) return;
    load();
    let wasDown = false;
    const ch = supabase
      .channel(`orders-kitchen-${rid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders", filter: `restaurant_id=eq.${rid}` }, (p) => {
        if (p.eventType === "DELETE") {
          const deletedId = (p.old as Partial<Order>).id;
          if (deletedId) setOrders((current) => current.filter((order) => order.id !== deletedId));
          return;
        }
        const n = p.new as Order;
        const previousStatus = (p.old as Partial<Order>).status ?? ordersRef.current.find((x) => x.id === n.id)?.status;
        if (n.status === "accepted" && (p.eventType === "INSERT" || previousStatus !== "accepted")) autoPrint(n, "acceptance");
        const becamePaid = p.eventType === "UPDATE" && n.status !== "awaiting_payment" && (n.payment_method === "online" || n.payment_method === "card_terminal") && (n.payment_status === "paid" || n.payment_status === "authorized") && !ordersRef.current.some((x) => x.id === n.id);
        // Borne + TPE : le ticket attend l'issue du paiement (Payé, ou bon de pré-commande si échec)
        const kioskCard = n.source === "kiosk" && n.payment_method === "card_terminal";
        if (p.eventType === "UPDATE" && kioskCard && deferred.current.has(n.id) && (n.payment_status === "paid" || n.payment_status === "failed")) {
          deferred.current.delete(n.id);
          autoPrint(n, "arrival");
        }
        if (p.eventType === "INSERT" && kioskCard && n.payment_status !== "paid" && n.status !== "awaiting_payment") {
          deferred.current.add(n.id);
          setTimeout(() => {
            if (!deferred.current.has(n.id)) return;
            const cur = ordersRef.current.find((x) => x.id === n.id) as (Order & { payment_ref?: string | null }) | undefined;
            if (cur?.payment_ref) return; // paiement TPE en cours
            deferred.current.delete(n.id);
            autoPrint(cur ?? n, "arrival");
          }, 8000);
        }
        if ((p.eventType === "INSERT" && n.status !== "awaiting_payment") || becamePaid) {
          toast.success(n.status === "pending_approval" ? `Nouvelle commande ${n.table_label ? `Table ${n.table_label}` : n.room_label ? `Chambre ${n.room_label}` : "libre-service"} · à valider` : `Nouvelle commande n° ${n.order_number}`, n.status === "pending_approval" ? { duration: 15000 } : undefined);
          if (soundRef.current) void nativeKitchen()?.ring().catch(() => {});
          if (audio.current && soundRef.current) { const ctx = audio.current; void ctx.resume().then(() => beep(ctx)).catch(() => {}); }
          if (!deferred.current.has(n.id)) autoPrint(n, "arrival");
        }
        if (p.eventType === "UPDATE" && previousStatus === "pending_approval" && n.status === "new") autoPrint(n, "arrival");
        setOrders((current) => {
          const next = current.filter((order) => order.id !== n.id);
          if (n.status !== "awaiting_payment") next.push(n);
          next.sort((a, b) => (a.slot ?? "").localeCompare(b.slot ?? "") || a.id.localeCompare(b.id));
          return rid ? applyOutbox(next, readOutbox(localStorage, rid)) : next;
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "order_print_logs", filter: `restaurant_id=eq.${rid}` }, (p) => {
        const log = p.new as PrintLog & { order_id: string };
        const orderId = p.eventType === "DELETE" ? (p.old as { order_id?: string }).order_id : log.order_id;
        if (!orderId) return;
        setLogs((current) => {
          const currentOrder = current[orderId] ?? [];
          const nextOrder = p.eventType === "DELETE"
            ? currentOrder.filter((entry) => entry.id !== (p.old as { id?: string }).id)
            : currentOrder.some((entry) => entry.id === log.id)
              ? currentOrder.map((entry) => entry.id === log.id ? log : entry)
              : [...currentOrder, log];
          return { ...current, [orderId]: nextOrder };
        });
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") { setLive(true); if (wasDown) { wasDown = false; void syncRef.current(); } }
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") { setLive(false); wasDown = true; }
      });
    return () => { supabase.removeChannel(ch); };
  }, [isStaff, rid, load, autoPrint]);

  // Rappel sonore tant qu'il reste des commandes non acceptées
  const expireCheck = useServerFn(checkStaffOrderDeadline);
  const pending = orders.filter((o) => o.status === "new" || o.status === "pending_approval").length;
  useEffect(() => {
    return startKitchenReminder(sound, ordersRef.current, () => {
      void nativeKitchen()?.ring().catch(() => {});
      const ctx = audio.current;
      if (ctx) void ctx.resume().then(() => beep(ctx)).catch(() => {});
    }, ringRef.current.repeatSeconds * 1000);
  }, [sound, pending, ringRef.current.repeatSeconds]);

  useEffect(() => () => { void audio.current?.close().catch(() => {}); }, []);
  const enableSound = async () => {
    try {
      if (!audio.current) audio.current = new AudioContext();
      await audio.current.resume(); beep(audio.current); setSound(true); setStarted(true);
      window.dispatchEvent(new Event("lc-professional-sound-start"));
    } catch { setSound(false); toast.error("Son indisponible : vérifiez le volume et réessayez d’activer le son."); }
  };

  /** Accepter : heure prévue fixée par le délai par défaut, ou choisie dans la modale (mode manuel). */
  const accept = (o: Order) => {
    if (timing.prepMode === "manual") { setCustomMinutes(""); setAcceptFor(o); return; }
    void move(o, "accepted", o.asap ? new Date(Date.now() + timing.defaultPrep * 60000).toISOString() : undefined);
  };
  const confirmAccept = (minutes?: number) => {
    const o = acceptFor; if (!o) return;
    const mins = minutes ?? Number(customMinutes);
    if (!Number.isInteger(mins) || mins < 1 || mins > 480) { toast.error("Indiquez un nombre de minutes entre 1 et 480"); return; }
    const ready = Date.now() + mins * 60000;
    // A scheduled order is never moved earlier than the time the customer chose.
    const slot = new Date(o.asap ? ready : Math.max(ready, new Date(o.slot).getTime())).toISOString();
    setAcceptFor(null); void move(o, "accepted", slot);
  };

  const notify = useServerFn(notifyOrderStatus);
  const acceptPreauth = useServerFn(acceptPreauthOrder), releasePreauth = useServerFn(releasePreauthOrder);
  const notifyRef = useRef(notify); notifyRef.current = notify;
  const queue = (o: Order, status: string, slot?: string, delivery?: ReturnType<typeof deliveryStatusPatch>) => {
    if (!rid) return;
    const change: StatusChange = { orderId: o.id, status, slot, ...(delivery ?? {}), at: new Date().toISOString() };
    setQueued(enqueueChange(localStorage, rid, change).length);
    toast.info("Hors-ligne : changement enregistré, il sera synchronisé au retour du réseau");
  };
  const move = async (o: Order, status: string, slot?: string) => {
    if (o.payment_status === "authorized" && (status === "accepted" || status === "cancelled")) {
      // Empreinte CB : capture à l'acceptation, libération au refus (serveur uniquement, jamais hors-ligne)
      if (!navigator.onLine) { toast.error("Connexion requise pour débiter ou relâcher l'empreinte bancaire."); return; }
      try {
        if (status === "accepted") {
          await acceptPreauth({ data: { orderId: o.id, ...(slot ? { slot } : {}) } });
          const { data: saved } = await supabase.from("orders").select("*").eq("id", o.id).eq("restaurant_id", rid ?? "").maybeSingle();
          if (saved) autoPrint(saved as unknown as Order, "acceptance");
          toast.success("Paiement débité, commande acceptée.");
        }
        else { await releasePreauth({ data: { orderId: o.id } }); toast.success("Empreinte bancaire relâchée : aucun débit pour le client."); }
        notify({ data: { orderId: o.id, origin: window.location.origin } }).catch(() => {});
      } catch (e) { toast.error(e instanceof Error ? e.message : "Opération bancaire impossible"); }
      await load(); return;
    }
    setOrders((prev) => prev.map((x) => (x.id === o.id ? { ...x, status, ...(slot ? { slot } : {}) } : x)));
    if (!navigator.onLine) { queue(o, status, slot); return; }
    const { data: saved, error } = await supabase.from("orders").update({ status, ...(slot ? { slot } : {}), updated_at: new Date().toISOString() }).eq("id", o.id).eq("restaurant_id", rid ?? "").select("*").maybeSingle();
    if (error && isNetworkError(error)) { queue(o, status, slot); return; }
    if (error) { toast.error("Mise à jour impossible"); load(); return; }
    if (!saved) { toast.error("Commande non modifiée : affichage actualisé"); void load(); return; }
    if (status === "accepted") autoPrint(saved as unknown as Order, "acceptance");
    if (status === "new") autoPrint(saved as unknown as Order, "arrival");
    if (status !== "no_show") notify({ data: { orderId: o.id, origin: window.location.origin } }).catch(() => {});
    // Commande validée en cuisine (ex. QR libre-service) : envoi à la caisse si pas encore fait
    if (feat.pos_sync && (status === "accepted" || status === "new") && !(o as { pos_status?: string | null }).pos_status) posSync({ data: { orderId: o.id } }).then(() => load()).catch(() => load());
  };

  const moveDelivery = async (o: Order, step: DeliveryStep) => {
    if (!rid || moving || o.mode !== "delivery" || o.status !== "ready") return;
    if (step === "delivered" && o.courier_status !== "en_route") return;
    const patch = deliveryStatusPatch(step);
    setMoving(o.id);
    try {
      if (!navigator.onLine) {
        setOrders((prev) => prev.map((x) => x.id === o.id ? { ...x, ...patch } : x));
        queue(o, patch.status, undefined, patch); return;
      }
      const { data: rows, error } = await supabase.from("orders").update(patch)
        .eq("id", o.id).eq("restaurant_id", rid).eq("mode", "delivery").eq("status", "ready")
        .or(step === "delivered" ? "courier_status.eq.en_route" : "courier_status.is.null,courier_status.eq.assigned")
        .select("id");
      if (error) throw error;
      if (!rows?.length) { toast.error("La commande a déjà changé : affichage actualisé."); await load(); return; }
      setOrders((prev) => prev.map((x) => x.id === o.id ? { ...x, ...patch } : x));
      void notify({ data: { orderId: o.id, origin: window.location.origin } }).catch(() => {});
      toast.success(step === "en_route" ? "Commande en livraison" : "Commande livrée");
    } catch (error) {
      if (isNetworkError(error as { message?: string })) {
        setOrders((prev) => prev.map((x) => x.id === o.id ? { ...x, ...patch } : x));
        queue(o, patch.status, undefined, patch);
      } else { toast.error("Mise à jour de la livraison impossible"); await load(); }
    } finally { setMoving(null); }
  };

  if (loading) return <p className="p-10 text-center text-muted-foreground">Chargement…</p>;
  if (user && !isStaff)
    return (
      <div className="mx-auto max-w-md p-10 text-center">
        <h1 className="text-4xl">Accès en attente</h1>
        <p className="mt-2 text-muted-foreground">Votre compte ({user.email}) n'a pas accès à ce restaurant.</p>
        <Button asChild className="mt-6 mr-2"><Link to="/espace">Mes restaurants</Link></Button>
        <Button className="mt-6" variant="secondary" onClick={() => supabase.auth.signOut()}>Se déconnecter</Button>
      </div>
    );

  const done = orders.filter((o) => o.status === "done");
  return (
    <div data-service-mode={serviceMode} className="admin-kitchen flex h-full min-h-0 flex-col overflow-hidden">
      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Plein écran indisponible</DialogTitle>
            <DialogDescription>Ce navigateur ne permet pas le plein écran ici. Sur iPad ou iPhone, ouvrez la Cuisine dans Safari puis utilisez Partager → Sur l’écran d’accueil pour l’ouvrir sans barre de navigateur. Dans l’aperçu, ouvrez l’application dans un onglet séparé.</DialogDescription>
          </DialogHeader>
          <Button onClick={() => setHelpOpen(false)}>Fermer</Button>
        </DialogContent>
      </Dialog>
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="kds-touch-dialog flex max-h-[92dvh] max-w-3xl flex-col">
          <DialogHeader><DialogTitle>Réglages & sections</DialogTitle></DialogHeader>
          <div className="min-h-0 space-y-6 overflow-y-auto overscroll-contain">
            <section className="space-y-3"><h2 className="text-lg font-semibold">Service & écran</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 [&_button]:min-h-14 [&_button]:w-full">
        <Button variant={serviceMode ? "secondary" : "outline"} aria-pressed={serviceMode} aria-label={serviceMode ? "Quitter le mode service" : "Activer le mode service"} title={serviceMode ? "Afficher la navigation" : "Mode service : replier la navigation"} onClick={() => setServiceMode((v) => !v)}>{serviceMode ? <PanelTopOpen /> : <PanelTopClose />}Mode service</Button>
        <Button variant="outline" disabled={fullscreenBusy} aria-label={fullscreen ? "Quitter le plein écran" : "Passer en plein écran"} title={fullscreen ? "Quitter le plein écran" : "Plein écran"} onClick={() => void toggleFullscreen()}>{fullscreen ? <Minimize /> : <Maximize />}Plein écran</Button>
        <Button variant={wake.active ? "default" : wake.wanted ? "destructive" : "outline"} aria-pressed={wake.wanted} disabled={!wake.supported}
          title={!wake.supported ? "Maintien de l'écran non pris en charge par ce navigateur" : wake.active ? "Écran maintenu allumé — cliquer pour désactiver" : wake.wanted ? "Maintien demandé mais inactif — touchez l'écran" : "Empêcher la mise en veille"}
          aria-label={wake.active ? "Écran maintenu allumé, désactiver" : "Empêcher la mise en veille"} onClick={wake.toggle}>
          {wake.active ? <Sun className="animate-pulse" /> : <MoonStar />}<span>{wake.active ? "Écran actif" : wake.wanted ? "Veille non bloquée" : "Anti-veille"}</span>
        </Button>
        {pinEnabled && <Button variant="secondary" onClick={onLock}><Lock /> Verrouiller</Button>}
        <div className="flex min-h-14 items-center justify-center gap-2 rounded-md border border-border"><ThemeToggle className="!w-14" /><span className="text-sm">Affichage</span></div>
        <Button variant="ghost" className="text-foreground" onClick={() => supabase.auth.signOut()} aria-label="Déconnexion"><LogOut />Déconnexion</Button>
        </div>
            {restaurant && <OrdersPausedToggle restaurant={{ id: restaurant.id, config: (restaurant.config ?? {}) as Restaurant["config"] }} />}
            </section>
            <section className="space-y-3"><h2 className="text-lg font-semibold">Sections & impression</h2>
            <Button variant="secondary" className="min-h-12 w-full" onClick={() => { setSettingsOpen(false); setHistoryOpen(true); }}><History />Ventes & tickets</Button>
        <nav aria-label="Gestion du restaurant" className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&_button]:min-h-14 [&_button]:w-full [&_button]:whitespace-normal">
        {isAdmin && <Button asChild variant="secondary"><Link to="/espace/$slug/carte" params={{ slug }}>Carte</Link></Button>}
        {feat.reservation && <Button asChild variant="secondary"><Link to="/espace/$slug/reservations" params={{ slug }}>Réservations</Link></Button>}
        {isAdmin && <Button asChild variant="secondary"><Link to="/espace/$slug/reglages" params={{ slug }}>Réglages</Link></Button>}
        {isAdmin && feat.qrcode && <Button asChild variant="secondary"><Link to="/espace/$slug/qr" params={{ slug }}>QR tables & avis</Link></Button>}
        {canSeeDisplayScreens(restaurant?.role ?? "kitchen", feat) && <Button asChild variant="secondary"><Link to="/espace/$slug/ecrans" params={{ slug }}>Écrans de suivi</Link></Button>}
        {canSeeLoyalty(restaurant?.role ?? "kitchen", feat) && <Button asChild variant="secondary"><Link to="/espace/$slug/fidelite" params={{ slug }}>Fidélité</Link></Button>}
        {showPos && <Button asChild variant="secondary"><Link to="/espace/$slug/caisse" params={{ slug }}>Caisse comptoir</Link></Button>}
        {isAdmin && feat.livraison && <Button asChild variant="secondary"><Link to="/espace/$slug/livraison" params={{ slug }}>Livraison & livreurs</Link></Button>}
        {restaurant?.role === "agency" && <Button asChild variant="secondary"><Link to="/espace/$slug/equipe" params={{ slug }}><Users /> Équipe</Link></Button>}
        {isAdmin && <Button asChild variant="secondary"><Link to="/espace/$slug/clients" params={{ slug }}>Clients</Link></Button>}
        {isAdmin && <Button asChild variant="secondary"><Link to="/espace/$slug/statistiques" params={{ slug }}>Conversion & abandons</Link></Button>}
        {isAdmin && <Button asChild variant="secondary"><Link to="/espace/tableau-de-bord">Ventes & statistiques</Link></Button>}
        {rid && <StockDialog slug={slug} restaurantId={rid} />}
        <PrinterSetup compact width={printing.width} shop={{ name: restaurant?.name ?? "", address: restaurant?.address ?? null, phone: restaurant?.phone ?? null, slug, customDomains: (restaurant?.config as Restaurant["config"] | null)?.customDomains }} />
        <Button size="sm" variant="outline" onClick={() => setDeviceWidth(printing.width === 80 ? 58 : 80)} aria-label={`Rouleau ${printing.width} mm — basculer en ${printing.width === 80 ? 58 : 80} mm`} title="Changer le format de rouleau sur cet appareil">
          <Printer className="h-4 w-4" />{printing.width} mm · {autoPrintLabel(printing)} · {printing.trigger === "acceptance" ? "à l’acceptation" : "à l’arrivée"}
        </Button>
        <Button size="sm" variant={rush ? "default" : "outline"} onClick={toggleRush} aria-pressed={rush} title={`Ticket de caisse automatique ${printing.trigger === "acceptance" ? "à l’acceptation" : "à l’arrivée"} sur cet appareil`}>
          <Printer className="h-4 w-4" />{rush ? "Mode rush : caisse auto ✓" : "Mode rush"}
        </Button>
        </nav>
            </section>
          </div>
        </DialogContent>
      </Dialog>
      {!started && (
        <div role="dialog" aria-modal="true" aria-labelledby="kds-start" className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-6">
          <div className="max-w-md rounded-xl border border-border bg-card p-6 text-center">
            <Volume2 className="mx-auto h-10 w-10 text-primary" />
            <h2 id="kds-start" className="mt-3 text-3xl">Démarrer le service</h2>
            <p className="mt-2 text-muted-foreground">Le navigateur exige un appui pour autoriser l'alerte sonore des nouvelles commandes.</p>
            <Button size="lg" className="mt-5 min-h-14 w-full text-base" onClick={enableSound}><Bell /> Démarrer avec le son</Button>
            <Button variant="ghost" className="mt-2 min-h-12 w-full" onClick={() => setStarted(true)}>Continuer sans son</Button>
          </div>
        </div>
      )}
      <Dialog open={!!acceptFor} onOpenChange={(v) => !v && setAcceptFor(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader>
            <DialogTitle>Accepter la commande n° {acceptFor?.order_number}</DialogTitle>
            <DialogDescription>Quand sera-t-elle prête ? Le client sera informé de cette heure.{acceptFor && !acceptFor.asap ? ` Heure demandée par le client : ${fmtTime(acceptFor.slot)}.` : ""}</DialogDescription>
          </DialogHeader>
          {acceptFor && !acceptFor.asap && <Button size="lg" className="h-auto min-h-14 w-full whitespace-normal py-3 text-center leading-snug text-base sm:text-lg" onClick={() => { const o = acceptFor; setAcceptFor(null); void move(o, "accepted"); }}><Clock className="h-5 w-5" />Garder l'heure demandée par le client ({fmtTime(acceptFor.slot)})</Button>}
          {acceptFor && !acceptFor.asap && <p className="text-sm text-muted-foreground">Commande programmée : les délais ci-dessous ne l'avanceront jamais avant {fmtTime(acceptFor.slot)}.</p>}
          <div className="rounded-xl border-2 border-primary/60 bg-primary/5 p-3">
            <Label htmlFor="accept-minutes" className="flex items-center gap-2 text-sm font-semibold sm:text-base"><Clock className="h-4 w-4 shrink-0 text-primary sm:h-5 sm:w-5" /> Saisir le nombre de minutes</Label>
            <div className="mt-2 flex items-end gap-2">
              <Input id="accept-minutes" type="number" inputMode="numeric" min={1} max={480} placeholder="Ex. 25" className="h-14 min-w-0 flex-1 text-center text-xl font-semibold sm:text-2xl" value={customMinutes} onChange={(e) => setCustomMinutes(e.target.value)} />
              <Button size="lg" className="h-14 shrink-0 whitespace-nowrap px-3 text-base sm:px-6 sm:text-lg" disabled={!customMinutes} onClick={() => confirmAccept()}><Check /> Valider</Button>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">Ou un délai rapide :</p>
          <div className="grid grid-cols-3 gap-2">
            {[10, 15, 20].map((m) => <Button key={m} variant="outline" size="lg" className="h-12 min-h-12 px-1 text-base sm:h-14 sm:min-h-14 sm:text-lg" onClick={() => confirmAccept(m)}>+{m} min</Button>)}
          </div>
        </DialogContent>
      </Dialog>
      {(!online || !live || queued > 0) && (
        <div role="status" aria-live="polite" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-destructive/40 bg-destructive/10 px-4 py-2 text-sm text-foreground">
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden />
          <strong>{!online ? "Mode hors-ligne actif" : !live ? "Reconnexion en cours…" : "Synchronisation en attente"}</strong>
          <span className="text-muted-foreground">
            Les commandes restent consultables{savedAt ? ` (sauvegardées à ${new Date(savedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })})` : ""}.
            {queued > 0 ? ` ${queued} changement${queued > 1 ? "s" : ""} en attente d'envoi.` : ""} Les nouvelles commandes apparaîtront au retour du réseau.
          </span>
          {online && queued > 0 && <Button size="sm" variant="outline" className="ml-auto min-h-10" onClick={() => void sync()}>Synchroniser</Button>}
        </div>
      )}
      <header className="kds-header border-b border-border">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
        <div className="kds-identity col-span-2 flex min-w-0 items-center gap-3 sm:col-span-4 lg:col-span-1">
        {restaurants.length > 1 && <Button asChild variant="ghost" size="icon" className="text-foreground" aria-label="Mes restaurants"><Link to="/espace"><ArrowLeft /></Link></Button>}
        <BrandLogo src={restaurant?.logo_url} name={restaurant?.name ?? ""} />
        <div className="mr-auto min-w-0"><p className="text-sm text-muted-foreground">Écran cuisine</p><h1 className="truncate">{restaurant?.name}</h1></div>
        </div>
        <Button variant={sound ? "secondary" : "destructive"} size="lg" onClick={sound ? () => setSound(false) : enableSound} aria-pressed={sound} aria-label={sound ? "Son activé — couper" : "Son coupé — activer"} title={sound ? "Couper le son" : "Activer le son"} className="min-h-12 text-base">
          {sound ? <Volume2 /> : <VolumeX />} <span className="hidden sm:inline">{sound ? "Son activé — couper" : "Son coupé — activer"}</span>
        </Button>
        <Button variant="outline" className="min-h-12" onClick={() => setHistoryOpen(true)}><History /><span className="hidden sm:inline">Ventes & tickets</span><span className="sr-only sm:hidden">Ventes & tickets</span></Button>
        <div className="col-span-2 flex items-center justify-end gap-2 lg:col-span-1">
          {showPos && <Button asChild className="min-h-12"><Link to="/espace/$slug/caisse" params={{ slug }}><Store /> Caisse</Link></Button>}
          <Button variant="outline" size="icon" className="min-h-12 min-w-12" aria-label="Réglages et sections" title="Réglages et sections" onClick={() => setSettingsOpen(true)}><Settings /></Button>
        </div>
        </div>
      </header>
      <div className="kds-service flex flex-wrap items-center justify-between gap-4 bg-primary px-6 py-5 text-primary-foreground">
        <p className="flex items-center gap-3 font-display text-2xl font-semibold"><ChefHat aria-hidden="true" /> Le service<span aria-hidden="true">.</span></p>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm"><span><strong className="text-xl tabular-nums">{orders.filter((o) => COLS.some((c) => c.s === o.status)).length}</strong> en cours</span><span><strong className="text-xl tabular-nums">{done.length}</strong> terminée(s)</span><span>CA <strong className="text-xl tabular-nums">{euro(done.filter((o) => !o.is_test).reduce((s, o) => s + Number(o.total), 0))}</strong></span></div>
      </div>
      {orders.some((o) => o.status === "pending_approval") && (
        <section aria-label="Commandes libre-service à valider" className="kds-approvals shrink-0 overflow-y-auto overscroll-contain border-b border-border bg-card px-4 py-4 lg:px-6">
          <h2 className="text-2xl">À valider par le service</h2>
          <ul className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {orders.filter((o) => o.status === "pending_approval").map((o) => (
              <li key={o.id} className="kds-incoming rounded-xl border border-primary p-3">
                <p className="text-xl font-bold">Nouvelle commande {o.table_label ? `Table ${o.table_label}` : o.room_label ? `Chambre ${o.room_label}` : "libre-service"}</p>
                <p className="font-semibold">N° {o.order_number} · {o.customer_name} · {formatMoney(Number(o.total), o.currency ?? "EUR")}</p>
                <p className="text-sm text-muted-foreground">{o.items.map((i) => `${i.qty}× ${i.name}`).join(", ")}</p>
                <div className="mt-2 flex gap-2">
                  <Button className="min-h-12 flex-1" onClick={() => move(o, "accepted")}><Check /> Valider & Envoyer en cuisine</Button>
                  <Button variant="outline" className="min-h-12" onClick={() => confirm("Refuser cette commande ?") && move(o, "cancelled")}>Refuser</Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="kds-board grid min-h-0 flex-1 gap-5 overflow-x-auto overflow-y-hidden p-4 lg:grid-cols-3 lg:p-6">
        {COLS.map((c) => {
          const list = orders.filter((o) => o.status === c.s);
          return (
            <section key={c.s} data-kds-status={c.s} aria-label={c.label} className="flex min-h-0 min-w-0 flex-col overflow-hidden">
              <h2 id={`kds-heading-${c.s}`} className="kds-column-heading mb-4 grid shrink-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <span className="flex items-center gap-2">{c.s === "new" ? <ShoppingBag aria-hidden="true" className="h-5 w-5" /> : c.s === "accepted" ? <ChefHat aria-hidden="true" className="h-5 w-5" /> : <Check aria-hidden="true" className="h-5 w-5" />}{c.label}</span><span className={cn("flex h-9 min-w-9 items-center justify-center rounded-md px-2 text-lg tabular-nums", c.s === "new" ? "bg-primary text-primary-foreground" : "bg-muted text-foreground")}>{list.length}</span>
              </h2>
              <div role="region" aria-labelledby={`kds-heading-${c.s}`} tabIndex={0} className="kds-column-scroll min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain">
                {list.map((o) => (
                   <article key={o.id} className={cn("kds-ticket rounded-lg border bg-card p-4", c.s === "new" ? "kds-incoming border-primary" : "border-border")}>
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
                      <div className="min-w-0 break-words">
                        <p className="font-display text-3xl leading-none">n° {o.order_number}</p>
                        <p className="text-sm">{o.customer_name}</p>
                      </div>
                      <div className="text-right">
                        <p className="flex items-center justify-end gap-1 font-display text-3xl leading-none text-primary">
                          {o.mode === "delivery" ? <Bike className="h-5 w-5" /> : <ShoppingBag className="h-5 w-5" />}{fmtTime(o.slot)}
                        </p>
                        {o.asap && c.s === "new" && <p className="text-xs font-semibold uppercase text-primary">Dès que possible</p>}
                        <p className="text-xs text-muted-foreground">{o.source === "kiosk" ? "BORNE · " : o.source === "phone" ? "TÉLÉPHONE IA · " : ""}{o.mode === "delivery" ? "Livraison" : o.mode === "dine_in" ? (o.room_label ? `ROOM SERVICE · CHAMBRE ${o.room_label}` : o.table_label ? `Sur place · TABLE ${o.table_label}` : "Sur place") : "À emporter"}</p>
                      </div>
                    </div>
                    {c.s === "new" && hasAcceptanceDeadline(o) && o.accept_deadline && !o.missed_at && <AcceptCountdown className="mt-3" deadline={o.accept_deadline} label="Temps restant pour accepter" onExpire={() => { void expireCheck({ data: { orderId: o.id } }).then((r) => { if (r.expired) toast.error(`Commande n° ${o.order_number} manquée : délai de 5 minutes dépassé.`); }).finally(() => load()); }} />}
                    {o.mode === "delivery" && <KitchenDeliveryInfo order={o} origin={deliveryConfig?.origin} />}
                    <ul className="mt-3 space-y-1.5 border-t border-border pt-3">
                      {o.items.map((it, i) => (
                        <li key={i}>
                          <p className="text-lg font-semibold"><span className="text-primary">{it.qty}×</span> {it.size ? <>{it.name.toUpperCase()} <strong className="font-black">[{it.size.name.toUpperCase()}]</strong></> : it.name}</p>
                          {ticketOptions(it, { name: "", currency: o.currency ?? "EUR", optionData: ticketOptionData }).map((d, j) => <p key={j} className="pl-5 text-sm font-semibold">{d}</p>)}
                          {!!it.allergens?.length && <p className="pl-5 text-sm font-semibold text-destructive">⚠ {it.allergens.map(allergenLabel).join(", ")}</p>}
                        </li>
                      ))}
                    </ul>
                    {o.notes && <p className="mt-2 rounded border-l-4 border-primary bg-accent p-3 text-sm font-medium">⚠ {o.notes}</p>}
                    {o.mode === "delivery" && <div className="mt-2 space-y-2">{o.courier_status === "en_route" && <p role="status" className="flex items-center gap-2 rounded-md bg-accent p-3 font-semibold text-accent-foreground"><Bike className="h-5 w-5" />En livraison</p>}<DriverSelect orderId={o.id} driverId={o.driver_id ?? null} drivers={drivers} courierStatus={o.courier_status ?? null} /></div>}
                    <div className="mt-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start gap-2 break-words text-sm text-muted-foreground">
                      {o.source === "kiosk" ? <span /> : <a href={`tel:${o.phone}`} className="flex items-center gap-1"><Phone className="h-3 w-3" />{o.phone}</a>}
                      <span>{formatMoney(Number(o.total), o.currency ?? "EUR")} · {o.is_test ? "CB Test (Admin) · Aucun encaissement" : o.payment_status === "authorized" ? "Empreinte CB · débit à l'acceptation" : o.payment_method === "online" && o.payment_status === "paid" ? `Payé en ligne (${String((o as { payment_ref?: string | null }).payment_ref ?? "").startsWith("mollie:") ? "Mollie" : String((o as { payment_ref?: string | null }).payment_ref ?? "").startsWith("paypal:") ? "PayPal" : String((o as { payment_ref?: string | null }).payment_ref ?? "").startsWith("lyra:") ? "Lyra" : "Stripe"})` : o.payment_status === "paid" ? "payé (terminal)" : o.payment_method === "online" ? "payé" : o.payment_method === "card_terminal" ? "CB au comptoir" : o.payment_method === "counter" ? "espèces/TR au comptoir" : "à encaisser"}</span>
                    </div>
                    <div className="mt-3 flex gap-2">
                      {c.s === "ready" && o.mode === "delivery" ? (
                        <Button size="lg" disabled={moving !== null} className="min-h-14 flex-1 text-base font-semibold" onClick={() => void moveDelivery(o, o.courier_status === "en_route" ? "delivered" : "en_route")}>
                          {o.courier_status === "en_route" ? <Check /> : <Bike />}{o.courier_status === "en_route" ? "Livrée" : "En livraison"}
                        </Button>
                      ) : <Button size="lg" className="min-h-14 flex-1 text-base font-semibold" onClick={() => (c.s === "new" ? accept(o) : move(o, c.next))}>{c.action}<ArrowRight aria-hidden="true" /></Button>}
                      {c.s === "new" && <Button size="lg" variant="outline" className="min-h-14" onClick={() => confirm("Refuser cette commande ?") && move(o, "cancelled")}>Refuser</Button>}
                    </div>
                    {canMarkNoShow(o) && <Button size="lg" variant="destructive" className="mt-2 min-h-12 w-full" onClick={() => confirm(`Marquer la commande #${o.order_number} comme perte (non récupérée) ? Elle ne sera pas encaissée.`) && move(o, "no_show")}><AlertTriangle />Marquer comme Perte</Button>}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button size="sm" variant="secondary" className="min-h-12 min-w-0 flex-1" onClick={() => setPreview({ order: o, kinds: ["kitchen"] })}><Printer /> {logs[o.id]?.length ? "Réimprimer cuisine" : "Cuisine"}</Button>
                      <Button size="sm" variant="secondary" className="min-h-12 min-w-0 flex-1" onClick={() => setPreview({ order: o, kinds: ["receipt"] })}><Printer /> Caisse</Button>
                      <Button size="sm" variant="secondary" className="min-h-12 min-w-0 flex-1" onClick={() => setPreview({ order: o, kinds: ["kitchen", "receipt"] })}><Printer /> Cuisine + Caisse</Button>
                      {!o.is_test && <InvoiceButton orderId={o.id} />}
                    </div>
                    {!o.is_test && <div className="mt-2 space-y-2"><RefundBadge o={o as never} /><RefundButton o={o as never} />{feat.pos_sync && <PosSyncStatus o={o as never} onDone={load} />}</div>}
                    {(printState[o.id] ?? logs[o.id]?.at(-1)?.status) === "failed" && <p role="alert" className="mt-2 rounded bg-destructive/20 p-2 text-sm">Impression échouée — vérifiez l'imprimante puis réimprimez.</p>}
                    {!!logs[o.id]?.length && (
                      <div className="mt-1">
                        <Button type="button" variant="ghost" size="sm" className="h-auto min-h-11 w-full justify-start px-0 text-xs text-muted-foreground underline" aria-expanded={openLog === o.id} onClick={() => setOpenLog(openLog === o.id ? null : o.id)}>
                          Historique d'impression ({logs[o.id]?.length ?? 0})
                        </Button>
                        {openLog === o.id && (
                          <ul className="mt-1 space-y-0.5 text-xs">
                            {(logs[o.id] ?? []).map((l) => (
                              <li key={l.id} className="flex justify-between gap-2">
                                <span>{new Date(l.created_at).toLocaleTimeString("fr-FR")} · {l.reprint ? "Réimpression" : "Impression"} {kindLabel(l.kinds)}{l.auto ? " (auto)" : ""}</span>
                                <span className={l.status === "ok" ? "text-primary" : "text-destructive"}>{l.status === "ok" ? "Envoyé" : "Échec"}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </article>
                ))}
                {!list.length && <div className="kds-empty flex flex-col items-center justify-center gap-3 py-12 text-center text-muted-foreground"><span className="font-display text-5xl font-semibold tabular-nums" aria-hidden="true">00</span><p className="text-sm">Aucune commande</p></div>}
              </div>
            </section>
          );
        })}
      </div>
      {rid && <KitchenHistory restaurantId={rid} open={historyOpen} onClose={() => setHistoryOpen(false)} shop={{ name: restaurant?.name ?? "", address: restaurant?.address ?? null, phone: restaurant?.phone ?? null, slug, customDomains: (restaurant?.config as Restaurant["config"] | null)?.customDomains, optionData: ticketOptionData, origin: deliveryConfig?.origin, ...ticketVatShop }} width={printing.width} fields={printingFields(printing)} onPrint={(order, kinds) => doPrint(order as Order, kinds)} />}
      <TicketPreviewDialog
        order={preview?.order ?? null}
        kinds={preview?.kinds ?? ["kitchen"]}
        shop={{ name: restaurant?.name ?? "", address: restaurant?.address ?? null, phone: restaurant?.phone ?? null, slug, customDomains: (restaurant?.config as Restaurant["config"] | null)?.customDomains, optionData: ticketOptionData, origin: deliveryConfig?.origin, ...ticketVatShop }}
        width={printing.width}
        kitchen={printingFields(printing)}
        onClose={() => setPreview(null)}
        onPrint={(o, kinds) => { setPreview(null); void doPrint(o as Order, kinds); }}
      />
    </div>
  );
}

function InvoiceButton({ orderId }: { orderId: string }) {
  const issue = useServerFn(issueInvoice);
  const [busy, setBusy] = useState(false);
  return (
    <Button size="sm" variant="secondary" className="min-h-12 min-w-0 flex-1" disabled={busy} onClick={async () => {
      setBusy(true);
      try { const inv = await issue({ data: { orderId } }); const { downloadInvoice } = await import("@/lib/invoice"); await downloadInvoice(inv); toast.success(`Facture ${inv.number} téléchargée`); }
      catch (e) { toast.error(e instanceof Error ? e.message : "Facture impossible"); }
      finally { setBusy(false); }
    }}><FileText /> Facture</Button>
  );
}

function Gated() {
  const { slug } = Route.useParams();
  const { loading, restaurants } = useStaff();
  const restaurant = restaurants.find((r) => r.slug === slug);
  if (loading) return <p role="status" className="p-6">Chargement…</p>;
  if (!restaurant) return <p role="alert" className="p-6">Accès refusé</p>;
  if (restaurant.role === "cashier") return <Navigate to="/espace/$slug/caisse" params={{ slug }} replace />;
  return <FeatureGate slug={slug} feature="kds"><KitchenAccessGate key={restaurant.id} restaurantId={restaurant.id} name={restaurant.name}>{(onLock, pinEnabled) => <Kitchen onLock={onLock} pinEnabled={pinEnabled} />}</KitchenAccessGate></FeatureGate>;
}
