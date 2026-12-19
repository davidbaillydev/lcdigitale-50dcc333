import { describe, expect, it } from "vitest";
import { createHmac } from "crypto";
import { moneyDecimals } from "@/lib/money";
import { PAYLIV_COUNTRIES, normalizePaylivPhone, paylivCountry, paylivCreateError, paylivOutcome, paylivStatusOrderId, paylivStep, paylivWebhookTrust } from "@/lib/payments/payliv-pay";
import { paylivSignatureValid } from "@/lib/payments/payliv-checkout";

const ID = "550e8400-e29b-41d4-a716-446655440000";
const order = { paymentId: ID, total: 5000, currency: "XAF" };

describe("PayLiv — Mobile Money sur le site", () => {
  it("n'est proposé que dans un pays couvert, avec la devise du pays", () => {
    expect(paylivCountry("GA", "XAF")?.operators.map((o) => o.id)).toEqual(["airtel", "moov"]);
    expect(paylivCountry("CM", "XAF")?.operators.map((o) => o.id)).toEqual(["mtn", "orange"]);
    expect(paylivCountry("GA", "EUR")).toBeNull();
    expect(paylivCountry("FR", "EUR")).toBeNull();
    expect(paylivCountry("TD", "XAF")).toBeNull(); // Tchad : carte uniquement chez PayLiv
  });

  it("met le numéro au format international du pays et refuse un autre pays", () => {
    const ga = PAYLIV_COUNTRIES.GA!, cm = PAYLIV_COUNTRIES.CM!, ci = PAYLIV_COUNTRIES.CI!;
    expect(normalizePaylivPhone(ga, "074 00 00 00")).toBe("+24174000000");
    expect(normalizePaylivPhone(ga, "+241 74 00 00 00")).toBe("+24174000000");
    expect(normalizePaylivPhone(cm, "670 00 00 00")).toBe("+237670000000");
    expect(normalizePaylivPhone(cm, "00237670000000")).toBe("+237670000000");
    expect(normalizePaylivPhone(ci, "07 00 00 00 00")).toBe("+2250700000000");
    expect(normalizePaylivPhone(cm, "+33 6 12 34 56 78")).toBeNull();
    expect(normalizePaylivPhone(cm, "1234")).toBeNull();
  });

  it("lit la suite attendue du client : validation sur le téléphone, code ou page sécurisée", () => {
    expect(paylivStep({ success: true, payment_id: ID, next_action: "wait_push", confirmation_instructions: "Validez avec votre code secret.", confirmation_expires_at: "2026-12-19T12:30:00.000Z" }))
      .toEqual({ paymentId: ID, step: { kind: "push", instructions: "Validez avec votre code secret.", url: null, expiresAt: "2026-12-19T12:30:00.000Z" } });
    expect(paylivStep({ success: true, payment_id: ID, status: "awaiting_otp", requires_otp: true, otp_instructions: "Composez *144*4*6*4000#." })?.step.kind).toBe("otp");
    expect(paylivStep({ success: true, payment_id: ID, next_action: "redirect", next_action_url: "https://pay.example/x" })?.step).toMatchObject({ kind: "redirect", url: "https://pay.example/x" });
    expect(paylivStep({ success: true, payment_id: ID, next_action: "redirect", next_action_url: "javascript:alert(1)" })?.step).toMatchObject({ kind: "push", url: null });
    expect(paylivStep({ success: true, payment_id: ID, expires_in: 600 }, 0)?.step.expiresAt).toBe("1970-01-01T00:10:00.000Z");
    expect(paylivStep({ success: false, payment_id: ID })).toBeNull();
    expect(paylivStep({ success: true })).toBeNull();
  });

  it("n'envoie en cuisine qu'un paiement confirmé du montant exact, dans la devise de la commande", () => {
    expect(paylivOutcome({ id: ID, status: "PAID", is_paid: true, amount: 5000, currency: "XAF" }, order)).toBe("paid");
    expect(paylivOutcome({ id: ID, status: "completed", is_paid: true, amount: 5000, currency: "XAF" }, order)).toBe("paid");
    expect(paylivOutcome({ id: ID, status: "PAID", is_paid: true, amount: 500, currency: "XAF" }, order)).toBe("mismatch");
    expect(paylivOutcome({ id: ID, status: "PAID", is_paid: true, amount: 5000, currency: "XOF" }, order)).toBe("mismatch");
    expect(paylivOutcome({ id: ID, status: "completed", is_paid: false, amount: 5000, currency: "XAF" }, order)).toBe("pending");
    expect(paylivOutcome({ id: "autre", status: "PAID", is_paid: true, amount: 5000, currency: "XAF" }, order)).toBe("pending");
    expect(paylivOutcome({ id: ID, status: "pending", is_paid: false }, order)).toBe("pending");
    expect(paylivOutcome({ id: ID, status: "failed", is_paid: false }, order)).toBe("failed");
    expect(paylivOutcome(null, order)).toBe("pending");
  });

  it("n'annule la commande que sur un refus certain de PayLiv", () => {
    expect(paylivCreateError(400, "MISSING_PHONE").definite).toBe(true);
    expect(paylivCreateError(403, null).definite).toBe(true);
    expect(paylivCreateError(504, "GATEWAY_TIMEOUT").definite).toBe(false);
    expect(paylivCreateError(0, null).definite).toBe(false);
  });

  it("n'accepte une confirmation que signée avec le secret du restaurant", async () => {
    const raw = JSON.stringify({ event: "payment.success", payment_id: ID }), secret = "whsec_restaurant_a";
    const good = createHmac("sha256", secret).update(raw).digest("hex");
    expect(await paylivSignatureValid(raw, good, secret)).toBe(true);
    expect(await paylivSignatureValid(raw, good, "whsec_restaurant_b")).toBe(false);
    expect(await paylivSignatureValid(`${raw} `, good, secret)).toBe(false);
    expect(await paylivSignatureValid(raw, "", secret)).toBe(false);
  });

  it("arrondit le total en francs CFA à l'unité et garde les centimes en euros", () => {
    const total = (n: number, c: "XAF" | "EUR") => Math.round(n * 10 ** moneyDecimals(c)) / 10 ** moneyDecimals(c);
    expect(total(1281.25, "XAF")).toBe(1281);
    expect(total(12.345, "EUR")).toBe(12.35);
  });

  it("sans secret enregistré, une notification n'est qu'un signal ; avec un secret, la signature est exigée", () => {
    expect(paylivWebhookTrust(null, false)).toBe("ping");
    expect(paylivWebhookTrust("", false)).toBe("ping");
    expect(paylivWebhookTrust("whsec_restaurant_a", true)).toBe("signed");
    expect(paylivWebhookTrust("whsec_restaurant_a", false)).toBe("refused");
  });

  it("ne rattache une commande sans signature que si PayLiv la déclare lui-même pour ce paiement", () => {
    expect(paylivStatusOrderId({ id: ID, metadata: { order_id: "commande-1" } }, ID)).toBe("commande-1");
    expect(paylivStatusOrderId({ id: "autre", metadata: { order_id: "commande-1" } }, ID)).toBeNull();
    expect(paylivStatusOrderId({ id: ID }, ID)).toBeNull();
    expect(paylivStatusOrderId(null, ID)).toBeNull();
  });
});
