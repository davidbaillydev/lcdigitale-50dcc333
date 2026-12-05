import { afterEach, describe, expect, it, vi } from "vitest";
import { stripeCall } from "@/lib/payments/stripe";
afterEach(() => vi.unstubAllGlobals());
describe("Stripe persisted idempotency header", () => {
  it("transmits the same durable key on repeat requests, with a timeout", async () => {
    const call = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "pi_test" }), { status: 200 }));
    vi.stubGlobal("fetch", call);
    await stripeCall("/payment_intents", "test-fixture-secret", { amount: "2500" }, { idempotencyKey: "durable-attempt-key" });
    call.mockResolvedValueOnce(new Response(JSON.stringify({ id: "pi_test" }), { status: 200 }));
    await stripeCall("/payment_intents", "test-fixture-secret", { amount: "2500" }, { idempotencyKey: "durable-attempt-key" });
    for (const args of call.mock.calls) {
      expect(args[1].headers["Idempotency-Key"]).toBe("durable-attempt-key");
      expect(args[1].signal).toBeInstanceOf(AbortSignal);
    }
  });
  it("keeps existing read-only Stripe calls compatible", async () => {
    const call = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "pi_test" }), { status: 200 })); vi.stubGlobal("fetch", call);
    await stripeCall("/payment_intents/pi_test", "test-fixture-secret");
    expect(call.mock.calls[0]?.[1]).toMatchObject({ method: "GET", body: null });
    expect(call.mock.calls[0]?.[1].headers).not.toHaveProperty("Idempotency-Key");
  });
  it("preserves an error PaymentIntent for server-only reconciliation", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { message: "fixture decline", payment_intent: { id: "pi_decline" } } }), { status: 402 })));
    await expect(stripeCall("/payment_intents", "test-fixture-secret", { amount: "2500" }, { idempotencyKey: "durable-attempt-key" }))
      .rejects.toMatchObject({ paymentIntent: { id: "pi_decline" } });
  });
});