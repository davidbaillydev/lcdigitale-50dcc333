import { describe, expect, it } from "vitest";
import { invoiceCodeExpired, orderSettled, ticketInvoiceUrl } from "@/lib/invoice-link";
import { ticketHtml, type TicketOrder } from "@/lib/ticket";
import { ticketEscpos } from "@/lib/escpos";
import { paymentLabel } from "@/lib/invoice.server";
import { automatedSender, matchOrders, parseAddress, resolveRestaurant, type AgentOrder, type Extracted } from "@/lib/invoice-agent";

const shop = { name: "Test", slug: "test", legal: { company: "TEST SAS", siret: "12345678900011" } };
const base: TicketOrder = { order_number: 12, mode: "pickup", slot: "2026-12-18T12:00:00Z", items: [{ name: "Tacos", qty: 1, total: 9 }], total: 9, payment_method: "counter", source: "kiosk", invoice_code: "AbCdEfGh12345-_x" };

describe("QR « Ma facture » sur les tickets", () => {
  it("figure sur les tickets client de la borne et de la caisse, quel que soit le moyen de paiement", () => {
    for (const source of ["kiosk", "pos"]) for (const payment_method of ["counter", "card_terminal", "online", "on_site"]) {
      expect(ticketInvoiceUrl({ ...base, source, payment_method } as TicketOrder, "receipt", shop)).toBe("https://restaurant.lcdigitale.fr/test/facture/AbCdEfGh12345-_x");
    }
    expect(ticketHtml(base, "receipt", 80, shop)).toContain("MA FACTURE");
    const bytes = ticketEscpos(base, "receipt", 58, shop);
    const text = String.fromCharCode(...bytes);
    expect(text).toContain("https://restaurant.lcdigitale.fr/test/facture/AbCdEfGh12345-_x");
  });
  it("n'apparaît ni en cuisine, ni sur un test, ni sans mentions légales, ni sur une commande du site", () => {
    expect(ticketInvoiceUrl(base, "kitchen", shop)).toBeNull();
    expect(ticketInvoiceUrl({ ...base, is_test: true }, "receipt", shop)).toBeNull();
    expect(ticketInvoiceUrl(base, "receipt", { slug: "test" })).toBeNull();
    expect(ticketInvoiceUrl({ ...base, source: "web" }, "receipt", shop)).toBeNull();
    expect(ticketHtml(base, "kitchen", 80, shop)).not.toContain("MA FACTURE");
  });
});

describe("facture disponible dès que la commande est réglée", () => {
  it("paiement confirmé ou commande remise au client, quel que soit le moyen", () => {
    expect(orderSettled({ status: "accepted", payment_status: "paid" })).toBe(true); // carte en ligne, terminal, caisse
    expect(orderSettled({ status: "done", payment_status: "pending" })).toBe(true); // espèces ou titres au comptoir, au retrait
    expect(orderSettled({ status: "accepted", payment_status: "pending" })).toBe(false);
    expect(orderSettled({ status: "cancelled", payment_status: "paid" })).toBe(false);
    expect(orderSettled({ status: "done", payment_status: "paid", is_test: true })).toBe(false);
  });
  it("le moyen de paiement réel de la caisse figure sur la facture", () => {
    expect(paymentLabel({ payment_method: "counter", pos_payments: [{ method: "cash" }, { method: "meal_voucher" }] })).toBe("Espèces + Titres restaurant");
    expect(paymentLabel({ payment_method: "counter", pos_payments: [{ method: "card" }] })).toBe("Carte bancaire");
    expect(paymentLabel({ payment_method: "counter" })).toBe("Comptoir (CB ou espèces)");
  });
  it("le code du ticket expire après un an", () => {
    const now = Date.parse("2026-12-18T00:00:00Z");
    expect(invoiceCodeExpired("2026-01-01T00:00:00Z", now)).toBe(false);
    expect(invoiceCodeExpired("2025-12-01T00:00:00Z", now)).toBe(true);
  });
});

const order = (o: Partial<AgentOrder>): AgentOrder => ({ id: crypto.randomUUID(), restaurant_id: "r1", order_number: 100, total: 18.5, created_at: "2026-12-17T19:00:00Z", email: null, is_test: false, status: "done", payment_status: "pending", currency: "EUR", invoice_code: "AbCdEfGh12345-_x", ...o });
const ask = (x: Partial<Extracted> = {}): Extracted => ({ category: "invoice_request", orderNumbers: [], amount: null, date: null, restaurant: null, ...x });
const now = Date.parse("2026-12-18T10:00:00Z");

describe("agent : à qui part un lien de facture", () => {
  it("répond à l'adresse enregistrée sur la commande", () => {
    const mine = order({ email: "Alexia@Example.com" });
    const m = matchOrders({ sender: "alexia@example.com", restaurantId: null, extracted: ask(), orders: [mine, order({ email: "autre@example.com" })], now });
    expect(m).toMatchObject({ found: true, via: "email" });
    if (m.found) expect(m.orders.map((o) => o.id)).toEqual([mine.id]);
  });
  it("n'envoie jamais la facture d'une commande rattachée à une autre adresse", () => {
    const m = matchOrders({ sender: "curieux@example.com", restaurantId: "r1", extracted: ask({ orderNumbers: [100], amount: 18.5 }), orders: [order({ email: "alexia@example.com" })], now });
    expect(m.found).toBe(false);
  });
  it("commande sans adresse (borne, caisse) : numéro et montant exacts du ticket exigés", () => {
    const kiosk = order({});
    expect(matchOrders({ sender: "pro@example.com", restaurantId: "r1", extracted: ask({ orderNumbers: [100], amount: 18.5 }), orders: [kiosk], now })).toMatchObject({ found: true, via: "ticket" });
    expect(matchOrders({ sender: "pro@example.com", restaurantId: "r1", extracted: ask({ orderNumbers: [100] }), orders: [kiosk], now }).found).toBe(false);
    expect(matchOrders({ sender: "pro@example.com", restaurantId: "r1", extracted: ask({ orderNumbers: [100], amount: 20 }), orders: [kiosk], now }).found).toBe(false);
  });
  it("ne répond pas si plusieurs commandes correspondent ou si la commande n'est pas réglée", () => {
    const two = [order({}), order({ restaurant_id: "r2" })];
    expect(matchOrders({ sender: "pro@example.com", restaurantId: null, extracted: ask({ orderNumbers: [100], amount: 18.5 }), orders: two, now }).found).toBe(false);
    expect(matchOrders({ sender: "a@example.com", restaurantId: null, extracted: ask(), orders: [order({ email: "a@example.com", status: "cancelled" })], now }).found).toBe(false);
  });
  it("ignore les robots et notre propre domaine, et ne devine pas un restaurant ambigu", () => {
    expect(automatedSender("no-reply@stripe.com", {})).toBe(true);
    expect(automatedSender("contact@lcdigitale.fr", {})).toBe(true);
    expect(automatedSender("client@gmail.com", { "auto-submitted": "auto-replied" })).toBe(true);
    expect(automatedSender("client@gmail.com", {})).toBe(false);
    expect(parseAddress('"Alexia Martin" <Alexia@Example.com>')).toEqual({ email: "alexia@example.com", name: "Alexia Martin" });
    const rs = [{ id: "a", name: "ISTANBUL" }, { id: "b", name: "ISTANBUL AUCAMVILLE" }, { id: "c", name: "TACOS HOUSE" }];
    expect(resolveRestaurant("Istanbul", rs)).toBeNull();
    expect(resolveRestaurant("Tacos House", rs)).toBe("c");
  });
});
