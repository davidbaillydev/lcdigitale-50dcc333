import { describe, expect, it } from "vitest";
import { getCatalog } from "@/lib/catalogs";
import { calculateVoiceQuote } from "@/lib/voice-quote";
import type { Restaurant } from "@/lib/shop";

const now = new Date("2026-11-30T09:00:00.000Z"); // lundi, 10 h à Paris
const restaurant = {
  id: "restaurant-test",
  slug: "test",
  name: "Test",
  city: null,
  address: null,
  phone: null,
  email: null,
  menu_key: "vierge",
  logo_url: null,
  menu: [{ id: "plats", label: "Plats", items: [{ id: "plat-a", name: "Plat A", price: 12 }] }],
  brand: {},
  opening: { "1": [[540, 1320]] },
  delivery: { minOrder: 20, fee: 3, freeFrom: 50, zones: [] },
  config: { timing: { asap: true }, lead: { pickup: 0, delivery: 0 }, serviceFee: { enabled: false, value: 0 } },
} as unknown as Restaurant;
const catalog = getCatalog(restaurant);
const args = { mode: "pickup" as const, lines: [{ itemId: "plat-a", qty: 1 }] };

describe("calculateVoiceQuote", () => {
  it("calcule un devis de retrait", () => {
    const result = calculateVoiceQuote(restaurant, catalog, args, new Set(), now);
    expect(result.subtotal).toBe(12);
    expect(result.delivery_fee).toBe(0);
    expect(result.total).toBe(12);
    expect(result.asap).toBe(true);
  });

  it("refuse un article inconnu", () => {
    expect(() => calculateVoiceQuote(restaurant, catalog, { ...args, lines: [{ itemId: "missing", qty: 1 }] }, new Set(), now)).toThrow("Article inconnu");
  });

  it("refuse un article en rupture", () => {
    expect(() => calculateVoiceQuote(restaurant, catalog, args, new Set(["plat-a"]), now)).toThrow("momentanément épuisé");
  });

  it("refuse une commande sous le minimum à emporter", () => {
    const r = { ...restaurant, config: { ...restaurant.config, pickupMinOrder: 15 } } as Restaurant;
    expect(() => calculateVoiceQuote(r, catalog, args, new Set(), now)).toThrow("Minimum à emporter");
  });

  it("calcule les frais de livraison après contrôle du code postal et du minimum", () => {
    const r = { ...restaurant, delivery: { minOrder: 20, fee: 3, freeFrom: 50, zones: [{ cp: "75001", city: "Paris" }] } } as Restaurant;
    const deliveryArgs = { mode: "delivery" as const, address: "12 rue de Paris", postal_code: "75001", lines: [{ itemId: "plat-a", qty: 2 }] };
    const result = calculateVoiceQuote(r, catalog, deliveryArgs, new Set(), now);
    expect(result.subtotal).toBe(24);
    expect(result.delivery_fee).toBe(3);
    expect(result.total).toBe(27);
    expect(result.city).toBe("Paris");
  });

  it("refuse une livraison hors zone", () => {
    const deliveryArgs = { mode: "delivery" as const, address: "12 rue de Paris", postal_code: "99999", lines: [{ itemId: "plat-a", qty: 2 }] };
    expect(() => calculateVoiceQuote(restaurant, catalog, deliveryArgs, new Set(), now)).toThrow("hors zone");
  });

  it("refuse un plat dont les horaires ne couvrent pas le créneau", () => {
    const scheduledMenu = [{ id: "plats", label: "Plats", items: [{ id: "plat-b", name: "Plat B", price: 10, schedule: { days: [2], start: "12:00", end: "14:00" } }] }];
    const r = { ...restaurant, menu: scheduledMenu } as unknown as Restaurant;
    const c = getCatalog(r);
    expect(() => calculateVoiceQuote(r, c, { mode: "pickup", lines: [{ itemId: "plat-b", qty: 1 }] }, new Set(), now)).toThrow("indisponible à cet horaire");
  });

  it("applique les frais de service configurés", () => {
    const r = { ...restaurant, config: { ...restaurant.config, serviceFee: { enabled: true, kind: "percent", value: 10 } } } as Restaurant;
    const result = calculateVoiceQuote(r, catalog, args, new Set(), now);
    expect(result.service_fee).toBe(1.2);
    expect(result.total).toBe(13.2);
  });

  it("refuse les commandes lorsque le restaurant les a suspendues", () => {
    const r = { ...restaurant, config: { ...restaurant.config, ordersPaused: true } } as Restaurant;
    expect(() => calculateVoiceQuote(r, catalog, args, new Set(), now)).toThrow("ne prend pas de commandes");
  });

  it("refuse un mode de commande désactivé", () => {
    const r = { ...restaurant, config: { ...restaurant.config, modes: { pickup: false } } } as Restaurant;
    expect(() => calculateVoiceQuote(r, catalog, args, new Set(), now)).toThrow("vente à emporter");
  });
});
