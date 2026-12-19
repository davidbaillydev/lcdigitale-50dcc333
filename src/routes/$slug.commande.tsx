import { useMoney } from "@/lib/money-context";
import { safeSession } from "@/lib/safe-storage";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Bike, CalendarClock, Clock, ShoppingBag, CreditCard, Smartphone, Store, Wallet, Landmark, MapPin, LocateFixed, CheckCircle2, XCircle } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { LoyaltyBanner } from "@/components/LoyaltyBanner";
import { CartLines } from "@/components/CartSheet";
import { CartSuggestions } from "@/components/CartSuggestions";
import { UpsellPrompt, upsellTitle, useUpsellOffer } from "@/components/UpsellPrompt";
import { isSimple, type UpsellOffer } from "@/lib/upsell";
import { ItemDialog } from "@/components/ItemDialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { MenuItem } from "@/lib/menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useCart } from "@/lib/cart";
import { unitPrice } from "@/lib/menu";
import { bestAutoDiscount, campaignOffer, promoLines } from "@/lib/promo";
import { useTable } from "@/lib/table";
import { findZone, zoneFee, type GeoZone } from "@/lib/geo";
import { AddressAutocomplete } from "@/components/AddressAutocomplete";
import { matchCpZone, type BanAddress } from "@/lib/address-autocomplete";
import { geocodeAddress } from "@/lib/delivery.functions";
import { computeServiceFee, serviceFeeLabel, type ServiceFeeChannel } from "@/lib/service-fee";
import { asapSlot, availableSlots, deliveryFee, fmtTime, isOpenNow, mobileMoneyMarket, modeEnabled, onlinePaymentEnabled, pickupMinOrder, timingOf } from "@/lib/shop";
import { createOrder } from "@/lib/orders.functions";
import { deliverySlotLoad } from "@/lib/delivery.functions";
import { capacityBucket } from "@/lib/shop";
import { onlinePaymentInfo } from "@/lib/payments.functions";
import { MobileMoneyPayment } from "@/components/MobileMoneyPayment";
import { paylivCountry, normalizePaylivPhone, type PaylivStep } from "@/lib/payments/payliv-pay";
import { countryOf } from "@/lib/country";
import { currencyOf } from "@/lib/money";
// Stripe Elements chargé seulement à l'étape de paiement (allège l'ouverture mobile)
const StripePayment = lazy(() => import("@/components/StripePayment").then((m) => ({ default: m.StripePayment })));
import { cn } from "@/lib/utils";
import { PromoCodeField, type AppliedDiscount } from "@/components/PromoCodeField";
import { EmbedBar } from "@/components/EmbedBar";
import { useOrderingState } from "@/hooks/use-orders-paused";
import { OrderingBanners } from "@/components/OrderingBanners";
import { useEmbedMode, orderSource, isEmbedded, embedReturnTo, openTop, pendingOrderKey } from "@/lib/embed";
import { featuresOf } from "@/lib/features";
import { useLoyaltyCard } from "@/hooks/use-loyalty-card";
import { LoyaltyRecover } from "@/components/LoyaltyRecover";
import { loyaltyRedemption } from "@/lib/loyalty";
import { orderTrackingSearch, orderTrackingReturnUrl } from "@/lib/order-tracking-link";

export const Route = createFileRoute("/$slug/commande")({
  head: () => ({
    meta: [
      { title: "Finaliser ma commande — LC Digitale" },
      { name: "description", content: "Choisissez click & collect ou livraison, votre créneau et votre mode de paiement." },
      { property: "og:title", content: "Finaliser ma commande — LC Digitale" },
      { property: "og:description", content: "Click & collect ou livraison." },
      { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Checkout,
});

function Checkout() {
  const euro = useMoney();
  const { lines, subtotal, clear, restaurant, qr, track, catalog, campaignOfferId, add, setQty } = useCart();
  useEffect(() => { if (lines.length) track("checkout_started", "Coordonnées & mode de retrait"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const DELIVERY = restaurant.delivery;
  const navigate = useNavigate();
  const submitFn = useServerFn(createOrder);
  const ordering = useOrderingState(restaurant);
  const [mode, setMode] = useState<"pickup" | "delivery">(modeEnabled(restaurant, "pickup") ? "pickup" : "delivery");
  const tableNo = useTable(restaurant.slug, restaurant.config.qr?.tables ?? 0);
  const table = tableNo ?? qr.room ?? (qr.self ? "self" : null);
  const paused = ordering.paused || (!table && (ordering.onlineOff || ordering.closed));
  const onsiteTitle = qr.room ? `Room service · Chambre ${qr.room}` : qr.self && !tableNo ? "Libre-service" : `Sur place · Table ${tableNo}`;
  const onsiteText = qr.room ? "Votre commande est préparée puis livrée dans votre chambre." : qr.self || restaurant.config.qr?.tableValidation ? "Votre commande sera vérifiée par notre équipe avant d'être envoyée en cuisine." : "Votre commande part directement en cuisine et vous est servie à table.";
  const [slots, setSlots] = useState<string[]>([]);
  const [slot, setSlot] = useState("");
  const timing = timingOf(restaurant);
  const [openNow, setOpenNow] = useState(false);
  const [when, setWhen] = useState<"asap" | "later">(timing.asap ? "asap" : "later");
  const [f, setF] = useState({ first_name: "", last_name: "", phone: "", email: "", address: "", postal_code: "", notes: "" });
  const [pay, setPay] = useState<"on_site" | "stripe" | "paypal" | "lyra" | "mollie" | "payliv">("on_site");
  const [busy, setBusy] = useState(false);
  const [cgv, setCgv] = useState(false);
  const [pro, setPro] = useState(false);
  const [bill, setBill] = useState({ company: "", siren: "", vatNumber: "", address: "", postalCode: "", city: "", email: "" });
  const setB = (k: keyof typeof bill) => (e: { target: { value: string } }) => setBill((b) => ({ ...b, [k]: k === "siren" ? e.target.value.replace(/\D/g, "").slice(0, 9) : k === "vatNumber" ? e.target.value.toUpperCase().replace(/\s/g, "") : e.target.value }));
  const proOk = !pro || (bill.company.trim().length >= 2 && /^\d{9}$/.test(bill.siren) && bill.address.trim().length >= 3 && /^\d{5}$/.test(bill.postalCode) && !!bill.city.trim());
  const infoFn = useServerFn(onlinePaymentInfo);
  const [online, setOnline] = useState<{ stripe: string | null; paypal: boolean; lyra: boolean; mollie: boolean; payliv: boolean; preauth?: boolean }>({ stripe: null, paypal: false, lyra: false, mollie: false, payliv: false });
  const [payment, setPayment] = useState<{ id: string; access: string; clientSecret: string; back?: string | undefined } | null>(null);
  // Mobile Money (PayLiv) : opérateurs du pays du restaurant, numéro à débiter et attente de confirmation sur place.
  const mmCountry = paylivCountry(countryOf(restaurant), currencyOf(restaurant));
  const [mm, setMm] = useState({ operator: "", phone: "", touched: false });
  const [mmPayment, setMmPayment] = useState<{ id: string; access: string; step: PaylivStep; back?: string | undefined } | null>(null);
  const mmOperator = mmCountry?.operators.find((o) => o.id === mm.operator) ?? mmCountry?.operators[0];
  const mmPhone = mmCountry ? normalizePaylivPhone(mmCountry, mm.touched ? mm.phone : f.phone) : null;
  const [promo, setPromo] = useState<{ d: AppliedDiscount | null; code?: string | undefined }>({ d: null });
  const loyaltyOn = featuresOf(restaurant.enabled_features).loyalty;
  const { token: loyaltyToken, card: loyaltyCard } = useLoyaltyCard(restaurant.slug, loyaltyOn);
  const [useLoyalty, setUseLoyalty] = useState(true);
  const onSiteOk = restaurant.config.payments?.on_site !== false;
  const embed = useEmbedMode(restaurant.slug, featuresOf(restaurant.enabled_features).embed);

  const isDelivery = mode === "delivery" && !table;
  const onlineOk = onlinePaymentEnabled(restaurant, table ? "dine_in" : mode);
  const firstOnline = (r: typeof online) => (r.mollie ? "mollie" : r.stripe ? "stripe" : r.paypal ? "paypal" : r.lyra ? "lyra" : r.payliv ? "payliv" : null);
  const firstCard = (r: typeof online) => (r.mollie ? "mollie" : r.stripe ? "stripe" : r.lyra ? "lyra" : null);
  const linkedOffer = campaignOffer(restaurant.config.marketing, campaignOfferId);
  useEffect(() => {
    infoFn({ data: { slug: restaurant.slug } }).then((r) => {
      setOnline(r);
    }).catch(() => {});
  }, [restaurant.slug, infoFn, onSiteOk]);
  useEffect(() => {
    if (!onlineOk && pay !== "on_site") setPay("on_site");
    else if (onlineOk && linkedOffer?.paymentMethod === "card" && pay === "on_site") { const f = firstCard(online); if (f) setPay(f); }
    else if (onlineOk && (isDelivery || !onSiteOk) && pay === "on_site") { const f = firstOnline(online); if (f) setPay(f); }
  }, [isDelivery, pay, online, onlineOk, onSiteOk, linkedOffer?.paymentMethod]);

  useEffect(() => {
    const s = availableSlots(restaurant, mode);
    setSlots(s);
    setSlot(s[0] ?? "");
    const o = timingOf(restaurant).asap && isOpenNow(restaurant, mode);
    setOpenNow(o);
    if (!o) setWhen("later"); else if (!timingOf(restaurant).scheduled) setWhen("asap");
  }, [mode, restaurant]);
  const loadFn = useServerFn(deliverySlotLoad);
  const [load, setLoad] = useState<{ minutes: number; full: Record<string, boolean> } | null>(null);
  useEffect(() => {
    if (mode !== "delivery") { setLoad(null); return; }
    let alive = true;
    const run = () => loadFn({ data: { slug: restaurant.slug } }).then((l) => { if (alive) setLoad(l); }).catch(() => {});
    run(); const t = setInterval(run, 30_000);
    return () => { alive = false; clearInterval(t); };
  }, [mode, restaurant.slug, loadFn]);
  const isFullSlot = (iso: string) => mode === "delivery" && !!load && load.full[capacityBucket(iso, load.minutes)] === true;
  const freeSlots = useMemo(() => slots.filter((s) => !isFullSlot(s)), [slots, load, mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const asapFull = openNow && isFullSlot(asapSlot(restaurant, mode));
  useEffect(() => {
    if (slot && isFullSlot(slot)) setSlot(freeSlots[0] ?? "");
    if (asapFull && when === "asap" && freeSlots[0]) { setWhen("later"); setSlot(freeSlots[0]); }
  }, [load]); // eslint-disable-line react-hooks/exhaustive-deps
  const asap = when === "asap" && openNow && !asapFull;

  const geoZones = DELIVERY.geoZones ?? [];
  const geoFn = useServerFn(geocodeAddress);
  const [geo, setGeo] = useState<{ lat: number; lng: number; zone: GeoZone | null; label?: string | undefined } | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [cpCheck, setCpCheck] = useState<{ ok: boolean; label: string } | null>(null);
  const checkPoint = (lat: number, lng: number, label?: string) => setGeo({ lat, lng, zone: findZone([lat, lng], geoZones), label });
  // Adresse choisie dans les suggestions : champs remplis + zone validée immédiatement, sans bouton.
  const selectAddress = (a: BanAddress) => {
    if (geoZones.length) {
      setF({ ...f, address: a.address, postal_code: `${a.postcode} ${a.city}`.trim() });
      checkPoint(a.lat, a.lng, a.label);
    } else {
      const zone = matchCpZone(DELIVERY.zones, a.postcode);
      setF({ ...f, address: a.address, postal_code: zone?.cp ?? "" });
      setCpCheck(zone ? { ok: true, label: a.label } : { ok: false, label: a.label });
    }
  };
  const checkAddress = async () => {
    setGeoBusy(true);
    try { const r = await geoFn({ data: { q: `${f.address} ${f.postal_code}`.trim() } }); if (!r) toast.error("Adresse introuvable, précisez la rue et la ville."); else checkPoint(r.lat, r.lng, r.label); }
    catch (e) { toast.error((e as Error).message); } finally { setGeoBusy(false); }
  };
  const locateMe = () => {
    if (!navigator.geolocation) { toast.error("Géolocalisation indisponible"); return; }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition((p) => { checkPoint(p.coords.latitude, p.coords.longitude); setGeoBusy(false); }, () => { toast.error("Position refusée : saisissez votre adresse."); setGeoBusy(false); }, { enableHighAccuracy: true, timeout: 10000 });
  };
  const fee = mode === "delivery" ? (geoZones.length ? (geo?.zone ? zoneFee(geo.zone, subtotal) : 0) : deliveryFee(restaurant, subtotal)) : 0;
  const discount = promo.d?.discount ?? 0;
  const cardPayment = pay === "stripe" || pay === "mollie" || pay === "lyra";
  const cardOffer = linkedOffer?.paymentMethod === "card" ? bestAutoDiscount([linkedOffer], {
    subtotal, mode: table ? "dine_in" : mode, channel: "web", now: new Date(), offerId: linkedOffer.id, paymentMethod: "card",
    lines: promoLines(catalog, lines, unitPrice), categoryIdOf: (id) => catalog.categories.find((c) => c.items.some((i) => i.id === id))?.id,
  }) : null;
  const serviceFee = computeServiceFee(restaurant.config.serviceFee, subtotal, mode as ServiceFeeChannel);
  const loyaltyRed = loyaltyCard ? loyaltyRedemption(loyaltyCard.points, subtotal - discount, loyaltyCard.settings, discount, pay === "stripe" || pay === "mollie") : null;
  const loyaltyDiscount = useLoyalty && loyaltyRed ? loyaltyRed.discount : 0;
  const total = Math.round((subtotal - discount - loyaltyDiscount + fee + serviceFee) * 100) / 100;
  const pickupMin = pickupMinOrder(restaurant);
  const belowMin = mode === "delivery" ? subtotal < (geoZones.length ? (geo?.zone?.minOrder ?? 0) : DELIVERY.minOrder) : mode === "pickup" && pickupMin != null && subtotal < pickupMin;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  const canSubmit = useMemo(
    () => table ? lines.length && !!f.first_name.trim() && !!f.last_name.trim() && f.phone.trim().length >= 8 : lines.length && (asap || (timing.scheduled && slot && !isFullSlot(slot))) && !!f.first_name.trim() && !!f.last_name.trim() && f.phone.trim().length >= 8 && !belowMin &&
      (mode === "pickup" || (f.address.trim().length > 4 && (geoZones.length ? !!geo?.zone : f.postal_code))),
    [lines, slot, f, belowMin, mode, table, asap, load, timing.scheduled, geo, geoZones.length],
  );

  // Écran « Avant de payer » : proposé une seule fois par commande, au premier clic sur la validation.
  const liveOffer = useUpsellOffer();
  const [offer, setOffer] = useState<UpsellOffer | null>(null);
  const [upsellItem, setUpsellItem] = useState<MenuItem | null>(null);
  const upsellKey = `upsell-asked-${restaurant.slug}`;
  const validate = () => {
    if (liveOffer && !safeSession.get(upsellKey)) { safeSession.set(upsellKey, "1"); setOffer(liveOffer); }
    else void submit();
  };
  const submit = async () => {
    if (pay === "on_site" ? !onSiteOk || isDelivery : !onlineOk || !online[pay]) return;
    setBusy(true);
    const embedded = isEmbedded();
    const back = embedded ? embedReturnTo(restaurant.slug) : null;
    let leaving = false;
    track(pay === "on_site" ? "checkout_started" : "payment_pending", pay === "on_site" ? "Validation (paiement sur place)" : `Paiement en ligne (${pay})`);
    try {
      const res = await submitFn({
        data: {
          ...f, restaurant: restaurant.slug, ...(table ? { mode: "dine_in" as const, ...(tableNo ? { table: tableNo } : {}), ...(qr.room ? { room: qr.room } : {}), ...(qr.self ? { qr: "self" as const } : {}), slot: new Date().toISOString(), address: "", postal_code: "" } : { mode, slot: asap ? new Date().toISOString() : slot, asap, ...(mode === "delivery" && geo ? { lat: geo.lat, lng: geo.lng } : {}) }), ...(promo.code ? { promo_code: promo.code } : {}), ...(campaignOfferId ? { campaign_offer: campaignOfferId } : {}), ...(loyaltyCard && loyaltyToken ? { loyalty_card: loyaltyToken, loyalty_use: loyaltyDiscount > 0 } : {}),
          payment_method: pay === "on_site" ? "on_site" : "online", cgv: true as const,
          ...(pro ? { billing: bill } : {}),
          origin: window.location.origin,
          ...orderSource(restaurant.slug),
          ...(embedded && back ? back : {}),
          ...(pay !== "on_site" ? { provider: pay } : {}),
          ...(pay === "payliv" && mmOperator ? { mobile_money: { phone: mmPhone ?? "", operator: mmOperator.id } } : {}),
          lines: lines.map((l) => ({ itemId: l.itemId, qty: l.qty, sel: l.sel })),
        },
      });
      safeSession.remove(upsellKey);
      if (embedded && (res.clientSecret || res.redirectUrl || res.form)) { try { safeSession.set(pendingOrderKey(restaurant.slug), res.id); } catch { /* */ } }
      if (res.clientSecret) { setPayment({ id: res.id, access: res.access, clientSecret: res.clientSecret, back: back?.returnTo }); return; }
      if (res.mobileMoney) { setMmPayment({ id: res.id, access: res.access, step: res.mobileMoney, back: back?.returnTo }); return; }
      if (res.redirectUrl) {
        leaving = true;
        if (!embedded) { window.location.assign(res.redirectUrl); return; }
        if (!openTop(res.redirectUrl)) { leaving = false; toast.info("La page de paiement s'est ouverte dans un nouvel onglet"); }
        return;
      }
      if (res.form) {
        // Formulaire signé envoyé à la page de paiement sécurisée Lyra / PayZen
        leaving = true;
        const form = document.createElement("form");
        form.method = "POST"; form.action = res.form.action;
        for (const [k, v] of Object.entries(res.form.fields)) {
          const i = document.createElement("input"); i.type = "hidden"; i.name = k; i.value = v; form.appendChild(i);
        }
        if (embedded) form.target = "_top";
        document.body.appendChild(form);
        try { form.submit(); } catch { form.target = "_blank"; form.submit(); toast.info("La page de paiement s'est ouverte dans un nouvel onglet"); }
        return;
      }
      track("completed", "Commande validée", res.id);
      clear();
      navigate({ to: "/$slug/suivi/$id", params: { slug: restaurant.slug, id: res.id }, search: orderTrackingSearch(res.access, back?.returnTo) });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur lors de la commande");
    } finally {
      if (!leaving) setBusy(false);
    }
  };

  const options = [
    ...(onSiteOk && !isDelivery ? [{ v: "on_site" as const, Icon: Store, t: table ? "À table / au comptoir" : "Au retrait", s: "Espèces, CB ou tickets resto", ok: true }] : []),
    ...(onlineOk ? [{ v: "stripe" as const, Icon: CreditCard, t: "Carte bancaire", s: online.stripe ? "Carte, Apple Pay, Google Pay" : "Non proposé par ce restaurant", ok: !!online.stripe }] : []),
    ...(onlineOk && online.mollie ? [{ v: "mollie" as const, Icon: CreditCard, t: online.preauth ? "Carte bancaire" : "Carte · Bancontact · Apple Pay", s: online.preauth ? "Montant bloqué, débité seulement quand le restaurant accepte" : "Page de paiement sécurisée Mollie", ok: true }] : []),
    ...(onlineOk && online.paypal ? [{ v: "paypal" as const, Icon: Wallet, t: "PayPal", s: "Compte PayPal ou carte via PayPal", ok: true }] : []),
    ...(onlineOk && online.lyra ? [{ v: "lyra" as const, Icon: Landmark, t: "Carte bancaire (banque)", s: "Page de paiement sécurisée Lyra / PayZen", ok: true }] : []),
    ...(onlineOk && online.payliv && mmCountry ? [{ v: "payliv" as const, Icon: Smartphone, t: "Mobile Money", s: mmCountry.operators.map((o) => o.name).join(" · "), ok: true }] : []),
  ].filter((o) => o.ok || (!online.paypal && !online.lyra && !online.mollie && !online.payliv));

  if (!lines.length)
    return (
      <div className="min-h-screen">{embed ? <EmbedBar hideCart /> : <SiteHeader hideCart />}
        <LoyaltyBanner enabledFeatures={restaurant.enabled_features} name={restaurant.name} label={restaurant.config.loyalty?.label} />
        <div className="mx-auto max-w-md px-4 py-20 text-center">
          <p className="text-muted-foreground">Votre panier est vide.</p>
          <Button asChild className="mt-4"><Link to="/$slug" params={{ slug: restaurant.slug }} search={{ offre: campaignOfferId }}>Voir la carte</Link></Button>
        </div>
      </div>
    );

  return (
    <div className={`min-h-screen ${embed ? "pb-6" : "pb-16"}`}>
      {embed ? <EmbedBar hideCart /> : <SiteHeader hideCart />}
      {!table && <OrderingBanners state={ordering} />}
      <LoyaltyBanner enabledFeatures={restaurant.enabled_features} name={restaurant.name} label={restaurant.config.loyalty?.label} />
      <div className={`mx-auto grid max-w-6xl gap-8 px-4 ${embed ? "py-4" : "py-8"} grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_380px]`}>
        <div className="min-w-0 space-y-8">
          {table ? <section className="rounded-xl border border-primary bg-primary/10 p-4"><h2 className="text-3xl">{onsiteTitle}</h2><p className="text-sm text-muted-foreground">{onsiteText}</p></section> : <>
          <section>
            <h2 className="text-3xl">1. Mode de retrait</h2>
            <div className="mt-3 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 sm:gap-3">
              {([["pickup", "À emporter", "Click & collect", ShoppingBag], ["delivery", "Livraison", DELIVERY.zones.length || geoZones.length ? "Dans notre zone de livraison" : "Indisponible", Bike]] as const).filter(([v]) => modeEnabled(restaurant, v)).map(([v, t, s, Icon]) => (
                <button key={v} onClick={() => setMode(v)} className={cn("min-w-0 break-words rounded-xl border p-3 text-left sm:p-4", mode === v ? "border-primary bg-primary/10" : "border-border")}>
                  <Icon className="mb-2 h-6 w-6 text-primary" />
                  <p className="font-semibold">{t}</p>
                  <p className="text-xs text-muted-foreground">{s}</p>
                </button>
              ))}
            </div>
          </section>

          <section>
            <h2 className="text-3xl">2. Quand souhaitez-vous votre commande ?</h2>
            {(openNow || timing.scheduled) ? (
              <div role="radiogroup" aria-label="Moment de la commande" className="mt-3 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 sm:gap-3">
                {openNow && !asapFull && (
                  <button type="button" role="radio" aria-checked={when === "asap"} onClick={() => setWhen("asap")} className={cn("min-w-0 break-words rounded-xl border p-3 text-left sm:p-4", when === "asap" ? "border-primary bg-primary/10" : "border-border")}>
                    <Clock className="mb-2 h-6 w-6 text-primary" />
                    <p className="font-semibold">Dès que possible</p>
                    <p className="text-xs text-muted-foreground">Vers {fmtTime(asapSlot(restaurant, mode))} · heure confirmée par le restaurant</p>
                  </button>
                )}
                {timing.scheduled && (
                  <button type="button" role="radio" aria-checked={when === "later"} onClick={() => setWhen("later")} className={cn("min-w-0 break-words rounded-xl border p-3 text-left sm:p-4", when === "later" ? "border-primary bg-primary/10" : "border-border")}>
                    <CalendarClock className="mb-2 h-6 w-6 text-primary" />
                    <p className="font-semibold">Choisir un horaire</p>
                    <p className="text-xs text-muted-foreground">{slots.length ? `${slots.length} créneau(x) aujourd'hui` : "Aucun créneau restant"}</p>
                  </button>
                )}
              </div>
            ) : null}
            {when === "later" && timing.scheduled && slots.length > 0 && (
              <div className="mt-3 max-w-xs">
                <Label htmlFor="slot-select">Horaire {mode === "delivery" ? "de livraison" : "de retrait"}</Label>
                <select id="slot-select" value={slot} onChange={(e) => setSlot(e.target.value)} className="mt-1 h-12 w-full rounded-lg border border-input bg-background px-3 text-base">
                  {slots.map((s) => <option key={s} value={s} disabled={isFullSlot(s)}>{fmtTime(s)}{isFullSlot(s) ? " — Complet" : ""}</option>)}
                </select>
              </div>
            )}
            {asapFull && <p role="status" className="mt-3 rounded-lg bg-primary/10 p-3 text-sm">Livraison immédiate complète{freeSlots[0] ? ` : prochain créneau disponible à ${fmtTime(freeSlots[0])}.` : "."} Le retrait reste possible.</p>}
            {!openNow && (!timing.scheduled || !slots.length) && (
              <p className="mt-3 rounded-lg bg-card p-4 text-sm text-muted-foreground">Plus aucun créneau disponible aujourd'hui. {restaurant.config.hoursLabel ? `Horaires : ${restaurant.config.hoursLabel}.` : ""}</p>
            )}
          </section>
          </>}

          <section className="space-y-3">
            <h2 className="text-3xl">{table ? "Vos coordonnées" : "3. Vos coordonnées"}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label htmlFor="fn">Prénom *</Label><Input id="fn" autoComplete="given-name" maxLength={60} value={f.first_name} onChange={set("first_name")} /></div>
              <div><Label htmlFor="n">Nom *</Label><Input id="n" autoComplete="family-name" maxLength={60} value={f.last_name} onChange={set("last_name")} /></div>
              <div className="sm:col-span-2"><Label htmlFor="p">Téléphone *</Label><Input id="p" type="tel" maxLength={20} value={f.phone} onChange={set("phone")} /></div>
              <div className="sm:col-span-2"><Label htmlFor="e">Email (pour la confirmation)</Label><Input id="e" type="email" maxLength={255} value={f.email} onChange={set("email")} /></div>
              {mode === "delivery" && !table && (
                <>
                  <div className="sm:col-span-2">
                    <Label htmlFor="a">Adresse *</Label>
                    <AddressAutocomplete id="a" placeholder="Commencez à taper votre adresse…" value={f.address}
                      onChange={(v) => { setGeo(null); setCpCheck(null); setF({ ...f, address: v }); }}
                      onSelect={selectAddress} />
                    <p className="mt-1 text-xs text-muted-foreground">Suggestions officielles dès la saisie : touchez une adresse pour vérifier automatiquement la livraison.</p>
                  </div>
                  {geoZones.length > 0 ? (
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="cp">Code postal et ville *</Label>
                    <Input id="cp" maxLength={80} placeholder="31770 Colomiers" value={f.postal_code} onChange={(e) => { setGeo(null); set("postal_code")(e); }} />
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="secondary" className="min-h-12 flex-1 sm:flex-none" disabled={geoBusy || f.address.trim().length < 5} onClick={checkAddress}><MapPin /> Vérifier mon adresse</Button>
                      <Button type="button" variant="ghost" className="min-h-12 flex-1 sm:flex-none" disabled={geoBusy} onClick={locateMe}><LocateFixed /> Me géolocaliser</Button>
                    </div>
                    {geo && (geo.zone
                      ? <div role="status" className="flex items-start gap-3 rounded-xl border-2 border-primary bg-primary/10 p-4">
                          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-primary" />
                          <div>
                            <p className="font-semibold">Bonne nouvelle : nous livrons à cette adresse !</p>
                            <p className="text-sm text-muted-foreground">{geo.zone.name} · minimum {euro(geo.zone.minOrder)} · frais {zoneFee(geo.zone, subtotal) ? euro(zoneFee(geo.zone, subtotal)) : "offerts"}</p>
                          </div>
                        </div>
                      : <div role="alert" className="flex items-start gap-3 rounded-xl border-2 border-destructive bg-destructive/10 p-4">
                          <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-destructive" />
                          <div>
                            <p className="font-semibold">Adresse hors zone de livraison</p>
                            <p className="text-sm text-muted-foreground">Désolé, nous ne livrons pas à cette adresse. Choisissez « À emporter » ou essayez une autre adresse.</p>
                          </div>
                        </div>)}
                  </div>
                  ) : (
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="cp">Ville *</Label>
                    <select id="cp" value={f.postal_code} onChange={(e) => { setCpCheck(null); set("postal_code")(e); }} className="mt-1 h-12 w-full rounded-md border border-input bg-background px-3 text-sm">
                      <option value="">Choisir votre commune…</option>
                      {DELIVERY.zones.map((z) => <option key={z.cp} value={z.cp}>{z.cp} — {z.city}</option>)}
                    </select>
                    {cpCheck && (cpCheck.ok
                      ? <div role="status" className="flex items-start gap-3 rounded-xl border-2 border-primary bg-primary/10 p-4">
                          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-primary" />
                          <div>
                            <p className="font-semibold">Bonne nouvelle : nous livrons à cette adresse !</p>
                            <p className="text-sm text-muted-foreground">Minimum {euro(DELIVERY.minOrder)} · frais {deliveryFee(restaurant, subtotal) ? euro(deliveryFee(restaurant, subtotal)) : "offerts"}</p>
                          </div>
                        </div>
                      : <div role="alert" className="flex items-start gap-3 rounded-xl border-2 border-destructive bg-destructive/10 p-4">
                          <XCircle className="mt-0.5 h-6 w-6 shrink-0 text-destructive" />
                          <div>
                            <p className="font-semibold">Adresse hors zone de livraison</p>
                            <p className="text-sm text-muted-foreground">Désolé, nous ne livrons pas {cpCheck.label}. Choisissez « À emporter » ou une commune desservie.</p>
                          </div>
                        </div>)}
                  </div>
                  )}
                </>
              )}
              <div className="sm:col-span-2"><Label htmlFor="no">Remarques (allergies, digicode…)</Label><Textarea id="no" maxLength={500} value={f.notes} onChange={set("notes")} /></div>
              <div className="sm:col-span-2 rounded-lg border border-border p-3">
                <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-medium">
                  <span className="min-w-0">Commande professionnelle <span className="block text-xs font-normal opacity-70">Facture au nom de votre société (SIREN)</span></span>
                  <input type="checkbox" role="switch" aria-label="Commande professionnelle" className="h-6 w-6 shrink-0 accent-[var(--primary)]" checked={pro} onChange={(e) => setPro(e.target.checked)} />
                </label>
                {pro && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2"><Label htmlFor="bc">Raison sociale *</Label><Input id="bc" maxLength={120} value={bill.company} onChange={setB("company")} /></div>
                    <div><Label htmlFor="bs">SIREN (9 chiffres) *</Label><Input id="bs" inputMode="numeric" value={bill.siren} onChange={setB("siren")} aria-invalid={!!bill.siren && !/^\d{9}$/.test(bill.siren)} /></div>
                    <div><Label htmlFor="bv">N° TVA intracom.</Label><Input id="bv" maxLength={15} placeholder="FR…" value={bill.vatNumber} onChange={setB("vatNumber")} /></div>
                    <div className="sm:col-span-2"><Label htmlFor="ba">Adresse de facturation *</Label><Input id="ba" maxLength={200} value={bill.address} onChange={setB("address")} /></div>
                    <div><Label htmlFor="bp">Code postal *</Label><Input id="bp" inputMode="numeric" maxLength={5} value={bill.postalCode} onChange={setB("postalCode")} /></div>
                    <div><Label htmlFor="bt">Ville *</Label><Input id="bt" maxLength={80} value={bill.city} onChange={setB("city")} /></div>
                    <div className="sm:col-span-2"><Label htmlFor="be">Email de facturation</Label><Input id="be" type="email" maxLength={255} value={bill.email} onChange={setB("email")} /></div>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section>
            <h2 className="text-3xl">4. Paiement</h2>
            <div className="mt-3 grid grid-cols-[repeat(2,minmax(0,1fr))] gap-2 sm:gap-3">
              {isDelivery && <p className="rounded-lg bg-muted p-2 text-xs text-muted-foreground">{mobileMoneyMarket(restaurant) ? "Livraison : paiement par Mobile Money à la commande (aucun paiement à la remise)." : "Livraison : paiement en ligne uniquement (aucun paiement à la remise)."}</p>}
              {options.map(({ v, Icon, t, s, ok }) => (
                <Button variant="outline" key={v} disabled={!ok || !!payment || !!mmPayment} onClick={() => setPay(v)} className={cn("h-auto min-w-0 flex-col items-start whitespace-normal break-words rounded-lg border p-3 text-left sm:p-4", !ok && "cursor-not-allowed opacity-50", pay === v ? "border-primary bg-primary/10" : "border-border")}>
                  <Icon className="mb-2 h-6 w-6 text-primary" />
                  <p className="font-semibold">{t}</p>
                  <p className="text-xs text-muted-foreground">{s}</p>
                </Button>
              ))}
            </div>
            {pay === "payliv" && mmCountry && mmOperator && (
              <fieldset disabled={!!mmPayment} className="mt-3 space-y-3 rounded-lg border border-border p-3 sm:p-4">
                <legend className="px-1 text-sm font-semibold">Votre compte Mobile Money</legend>
                <div role="radiogroup" aria-label="Opérateur Mobile Money" className="flex flex-wrap gap-2">
                  {mmCountry.operators.map((o) => (
                    <button type="button" key={o.id} role="radio" aria-checked={mmOperator.id === o.id} onClick={() => setMm((m) => ({ ...m, operator: o.id }))}
                      className={cn("min-h-11 rounded-lg border px-4 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-60", mmOperator.id === o.id ? "border-primary bg-primary/10 text-primary" : "border-border hover:border-primary/60")}>{o.name}</button>
                  ))}
                </div>
                <div>
                  <Label htmlFor="mm-phone">Numéro {mmOperator.name} à débiter *</Label>
                  <Input id="mm-phone" type="tel" inputMode="tel" autoComplete="tel" maxLength={20} placeholder={`+${mmCountry.prefix} …`} value={mm.touched ? mm.phone : f.phone}
                    aria-invalid={!mmPhone && (mm.touched ? !!mm.phone : !!f.phone)} aria-describedby="mm-phone-help" onChange={(e) => setMm((m) => ({ ...m, phone: e.target.value, touched: true }))} />
                  <p id="mm-phone-help" className={cn("mt-1 text-xs", mmPhone || !(mm.touched ? mm.phone : f.phone) ? "text-muted-foreground" : "text-destructive")}>
                    {mmPhone ? `La demande de paiement sera envoyée au ${mmPhone}. Vous la validez sur votre téléphone, sans quitter cette page.` : `Saisissez un numéro du pays (indicatif +${mmCountry.prefix}).`}
                  </p>
                </div>
              </fieldset>
            )}
            {(pay === "paypal" || pay === "lyra" || pay === "mollie") && <p className="mt-2 text-xs text-muted-foreground">Vous serez redirigé vers la page de paiement sécurisée, puis ramené au suivi de votre commande.</p>}
            {!!cardOffer && !promo.code && (cardPayment
              ? promo.d?.code === `AUTO-${linkedOffer?.id}` && <p role="status" className="mt-3 rounded-lg bg-primary/10 p-3 text-sm font-medium text-primary">Remise de {euro(cardOffer.discount)} incluse avec le paiement par carte.</p>
              : <p role="status" className="mt-3 rounded-lg bg-muted p-3 text-sm">Payez par carte pour garder vos {euro(cardOffer.discount)} de remise.</p>)}
          </section>
        </div>

        <aside className="h-fit rounded-xl border border-border bg-card p-5 lg:sticky lg:top-20">
          <h2 className="text-3xl">Récapitulatif</h2>
          <CartLines />
          {!payment && <CartSuggestions className="mb-3" />}
          {!payment && <div className="mb-3"><PromoCodeField lines={promoLines(catalog, lines, unitPrice)} slug={restaurant.slug} subtotal={subtotal} channel="web" mode={table ? "dine_in" : mode} email={f.email} phone={f.phone} offerId={campaignOfferId} paymentMethod={cardPayment ? "card" : "other"} onChange={(d, code) => setPromo({ d, code })} /></div>}
          <div className="space-y-1 border-t border-border pt-3 text-sm">
            <div className="flex justify-between"><span>Sous-total</span><span className={discount > 0 ? "text-muted-foreground line-through" : undefined}>{euro(subtotal)}</span></div>
            {discount > 0 && <div className="flex justify-between text-primary"><span>{promo.d?.label}</span><span>-{euro(discount)}</span></div>}
            {loyaltyOn && !loyaltyCard && !payment && <LoyaltyRecover slug={restaurant.slug} phone={f.phone} />}
            {loyaltyCard && (loyaltyRed ? (
              <label className="flex items-center justify-between gap-2 rounded-lg bg-primary/10 p-2 text-primary">
                <span className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={useLoyalty} onChange={(e) => setUseLoyalty(e.target.checked)} />Utiliser ma cagnotte fidélité ({euro(loyaltyCard.value)})</span>
                {useLoyalty && <span>-{euro(loyaltyRed.discount)}</span>}
              </label>
            ) : <p className="text-xs text-muted-foreground">Cagnotte fidélité : {euro(loyaltyCard.value)} ({loyaltyCard.points} pts){discount > 0 && !loyaltyCard.settings.stackWithPromo ? " — non cumulable avec cette remise" : pay !== "stripe" && pay !== "mollie" ? " — utilisable avec un paiement par carte bancaire" : ""}</p>)}
            {serviceFee > 0 && <div className="flex justify-between"><span>{serviceFeeLabel(restaurant.config.serviceFee)}</span><span>{euro(serviceFee)}</span></div>}
            {mode === "delivery" && <div className="flex justify-between"><span>Livraison</span><span>{fee ? euro(fee) : "Offerte"}</span></div>}
            <div className="flex justify-between pt-2 text-lg font-bold"><span>Total</span><span className="text-primary">{euro(total)}</span></div>
          </div>
          {belowMin && <p className="mt-3 text-sm text-destructive">{mode === "pickup" ? `Minimum ${euro(pickupMin ?? 0)} à emporter.` : `Minimum ${euro(geoZones.length ? (geo?.zone?.minOrder ?? 0) : DELIVERY.minOrder)} en livraison.`}</p>}
          {mmPayment && mmOperator ? (
            <MobileMoneyPayment orderId={mmPayment.id} access={mmPayment.access} step={mmPayment.step} amount={euro(total)} operator={mmOperator.name}
              onRetry={() => setMmPayment(null)}
              onPaid={() => { navigate({ to: "/$slug/suivi/$id", params: { slug: restaurant.slug, id: mmPayment.id }, search: orderTrackingSearch(mmPayment.access, mmPayment.back) }); }} />
          ) : payment && online.stripe ? (
            <div className="mt-4">
              <Suspense fallback={<p className="py-6 text-center text-sm text-muted-foreground">Chargement du paiement sécurisé…</p>}>
              <StripePayment publishableKey={online.stripe} clientSecret={payment.clientSecret} label={`Payer ${euro(total)}`}
                returnUrl={orderTrackingReturnUrl(window.location.origin, restaurant.slug, payment.id, payment.access, payment.back)} onCancel={() => setPayment(null)} /></Suspense>
            </div>
          ) : (<>
            <label className="mt-4 flex min-h-11 items-start gap-3 text-sm">
              <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--primary)]" checked={cgv} onChange={(e) => setCgv(e.target.checked)} />
              <span>J'accepte les <Link to="/$slug/cgv" params={{ slug: restaurant.slug }} target="_blank" className="underline">conditions générales de vente</Link> et la <Link to="/$slug/confidentialite" params={{ slug: restaurant.slug }} target="_blank" className="underline">politique de confidentialité</Link>.</span>
            </label>
            {paused && <p role="alert" className="mt-3 rounded-lg bg-destructive/10 p-2 text-sm font-semibold text-destructive">{ordering.paused ? "Le restaurant ne prend pas de commandes pour le moment" : ordering.onlineOff ? "Commandes en ligne désactivées pour le moment" : "Restaurant actuellement fermé"}</p>}
            {embed && pay !== "on_site" && pay !== "payliv" && <p className="mt-3 rounded-lg bg-muted p-2 text-xs text-muted-foreground">Vous allez être redirigé vers la page de paiement sécurisée.</p>}
            <Button size="lg" className="mt-4 w-full font-semibold" disabled={paused || !canSubmit || !proOk || !cgv || busy || (pay === "on_site" ? !onSiteOk || isDelivery : !onlineOk || !online[pay]) || (pay === "payliv" && !mmPhone)} onClick={validate}>
              {busy ? "Envoi…" : pay === "on_site" ? `Valider la commande · ${euro(total)}` : pay === "paypal" ? `Payer avec PayPal · ${euro(total)}` : pay === "payliv" ? `Payer par Mobile Money · ${euro(total)}` : `Continuer vers le paiement · ${euro(total)}`}
            </Button>
          </>)}
        </aside>
      </div>
      <Dialog open={!!offer} onOpenChange={(o) => { if (!o) setOffer(null); }}>
        {offer && (
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle className="text-2xl">{upsellTitle(offer)}</DialogTitle>
              <DialogDescription>Une dernière suggestion avant de valider. Les prix sont ceux de la carte.</DialogDescription>
            </DialogHeader>
            <UpsellPrompt offer={offer} variant="web" skipLabel="Non merci, valider ma commande"
              onPick={(i) => { setOffer(null); if (isSimple(i)) { add(i.id, {}); toast.success(`${i.name} ajouté — vérifiez le total puis validez.`); } else setUpsellItem(i); }}
              onUpgrade={(u) => { setOffer(null); setQty(u.key, 0); add(u.itemId, u.sel, u.qty); toast.success(`${u.itemName} : « ${u.to} » — vérifiez le total puis validez.`); }}
              onSkip={() => { setOffer(null); void submit(); }} />
          </DialogContent>
        )}
      </Dialog>
      <ItemDialog item={upsellItem} onClose={() => setUpsellItem(null)} />
    </div>
  );
}
