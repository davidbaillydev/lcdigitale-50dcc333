import { assertItemAvailable, itemOrderDate, isValidSlot, isOpenNow, asapSlot, timingOf, modeEnabled, deliveryFee, pickupMinOrder, ordersPaused, ORDERS_PAUSED_MSG, type Restaurant } from "./shop";
import { validateSelections, orderLine } from "./menu";
import { formatMoney, currencyOf } from "./money";
import { computeServiceFee } from "./service-fee";
import { findZone, zoneFee } from "./geo";
import type { Catalog } from "./catalogs";

export type VoiceQuoteArgs = {
  customer_name: string;
  phone: string;
  mode: "pickup" | "delivery";
  slot?: string;
  address?: string;
  postal_code?: string;
  lat?: number;
  lng?: number;
  notes?: string;
  lines: { itemId: string; qty: number; sel?: Record<string, string[]>; notes?: string }[];
};

export function calculateVoiceQuote(r: Restaurant, catalog: Catalog, args: VoiceQuoteArgs, soldOut: Set<string>, now = new Date()) {
  if (ordersPaused(r)) throw new Error(ORDERS_PAUSED_MSG);
  if (!modeEnabled(r, args.mode)) throw new Error(args.mode === "delivery" ? "La livraison n'est pas proposée." : "La vente à emporter n'est pas proposée.");

  const asap = !args.slot;
  const slot = args.slot ?? asapSlot(r, args.mode, now);
  if (asap) {
    if (!timingOf(r).asap || !isOpenNow(r, args.mode, now)) throw new Error("Le restaurant est fermé ou ne propose pas les commandes immédiates : choisissez un créneau d'ouverture.");
  } else if (!isValidSlot(r, args.mode, slot, now)) {
    throw new Error("Créneau indisponible, proposez-en un autre.");
  }

  const date = itemOrderDate(asap, slot, now);
  const items = args.lines.map((line) => {
    const item = catalog.itemsById[line.itemId];
    if (!item) throw new Error(`Article inconnu : ${line.itemId}`);
    assertItemAvailable(item, date);
    if (soldOut.has(item.id)) throw new Error(`« ${item.name} » est momentanément épuisé. Retirez-le de votre commande.`);
    const sel = line.sel ?? {};
    const validation = validateSelections(item, sel);
    if (validation) throw new Error(`${item.name} : ${validation}`);
    const category = catalog.categories.find((c) => c.items.some((i) => i.id === item.id))?.label;
    const computed = orderLine(item, sel, line.qty, category);
    return { ...computed, details: [...computed.details, ...(line.notes ? [line.notes] : [])] };
  });
  const subtotal = Math.round(items.reduce((sum, line) => sum + line.total, 0) * 100) / 100;
  const currency = currencyOf(r);
  let fee = 0;
  let city: string | null = null;
  let zoneName: string | null = null;

  if (args.mode === "delivery") {
    const geoZones = r.delivery.geoZones ?? [];
    if (geoZones.length) {
      if (args.lat == null || args.lng == null) throw new Error("Pour vérifier la zone de livraison, Kaito doit faire confirmer l'adresse et sa position.");
      const zone = findZone([args.lat, args.lng], geoZones);
      if (!zone) throw new Error("Désolé, cette adresse est hors de notre zone de livraison.");
      if (!args.address || args.address.length < 5) throw new Error("Adresse de livraison requise.");
      if (subtotal < zone.minOrder) throw new Error(`Minimum de commande pour ${zone.name} : ${formatMoney(zone.minOrder, currency)}`);
      fee = zoneFee(zone, subtotal);
      zoneName = zone.name;
    } else {
      const zone = r.delivery.zones?.find((z: { cp: string }) => z.cp === args.postal_code);
      if (!zone) throw new Error("Adresse hors zone de livraison.");
      city = zone.city;
      if (!args.address || args.address.length < 5) throw new Error("Adresse de livraison requise.");
      if (subtotal < r.delivery.minOrder) throw new Error(`Minimum en livraison : ${formatMoney(r.delivery.minOrder, currency)}`);
      fee = deliveryFee(r, subtotal);
    }
  } else {
    const min = pickupMinOrder(r);
    if (min != null && subtotal < min) throw new Error(`Minimum à emporter : ${formatMoney(min, currency)}`);
  }

  const serviceFee = computeServiceFee(r.config?.serviceFee, subtotal, args.mode);
  const total = Math.round((subtotal + fee + serviceFee) * 100) / 100;
  return { items, subtotal, delivery_fee: fee, service_fee: serviceFee, discount: 0, total, currency, city, zone_name: zoneName, slot, asap };
}

// Kept separate so the delivery-zone calculation remains explicit and testable.
function awaitableNever(): never {
  throw new Error("La vérification de cette zone de livraison nécessite une adresse géolocalisée.");
}
