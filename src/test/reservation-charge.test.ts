import { describe, expect, it, vi } from "vitest";
import { runNoShowCharge, type ChargeAttempt, type ChargeDependencies } from "@/lib/reservation-charge.server";
import { reservationDisplay, reservationStatusInput, assertReservationTransition } from "@/lib/reservation-security";

const original: ChargeAttempt = {
  id: "00000000-0000-4000-8000-000000000010", reservation_id: "00000000-0000-4000-8000-000000000011",
  restaurant_id: "restaurant", state: "processing", idempotency_key: "persisted-key", amount_minor: 2500,
  currency: "eur", stripe_customer: "cus_fixture", payment_method: "pm_fixture",
  provider_fingerprint: "fingerprint", payment_intent: null,
};
const intent = (status = "succeeded") => ({
  id: "pi_fixture", status, amount: 2500, currency: "eur", customer: "cus_fixture", payment_method: "pm_fixture",
  metadata: { reservation_id: original.reservation_id, attempt_id: original.id },
});
function fixture() {
  let attempt = { ...original }; let claimed = false;
  const claim = vi.fn<ChargeDependencies["claim"]>(async () => {
    const created = !claimed; claimed = true;
    return { created, attempt: { ...attempt }, charged: 0 };
  });
  const finish = vi.fn(async (_a: ChargeAttempt, state: "succeeded" | "failed" | "uncertain", pi: string | null) => {
    attempt = { ...attempt, state, payment_intent: pi };
  });
  const stripe = vi.fn<ChargeDependencies["stripe"]>().mockResolvedValue(intent());
  const deps = { claim, finish, stripe, fingerprint: "fingerprint" };
  return { deps, set: (a: Partial<ChargeAttempt>) => { attempt = { ...attempt, ...a }; claimed = true; } };
}
describe("durable no-show orchestration", () => {
  it("two simultaneous requests create only one debit with the persisted key", async () => {
    const { deps } = fixture();
    deps.stripe.mockImplementation(async (path) => path.includes("search") ? { data: [], has_more: false } : intent());
    const results = await Promise.allSettled([runNoShowCharge(deps), runNoShowCharge(deps)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(deps.stripe.mock.calls.filter(([path]) => path === "/payment_intents")).toHaveLength(1);
    expect(deps.stripe).toHaveBeenCalledWith("/payment_intents", expect.objectContaining({ amount: "2500", currency: "eur" }), "persisted-key");
  });
  it("a successful attempt cannot be charged again", async () => {
    const { deps } = fixture();
    await expect(runNoShowCharge(deps)).resolves.toEqual({ charged: 25 });
    await expect(runNoShowCharge(deps)).resolves.toEqual({ charged: 25 });
    expect(deps.stripe).toHaveBeenCalledTimes(1);
  });
  it("timeout is durable; retry searches, never POSTs another debit", async () => {
    const { deps } = fixture();
    deps.stripe.mockRejectedValueOnce(new Error("timeout")).mockResolvedValue({ data: [], has_more: false });
    await expect(runNoShowCharge(deps)).rejects.toThrow("incertain");
    expect(deps.finish).toHaveBeenCalledWith(expect.objectContaining({ idempotency_key: "persisted-key" }), "uncertain", null);
    await expect(runNoShowCharge(deps)).rejects.toThrow("incertain");
    expect(deps.stripe.mock.calls.filter(([path]) => path === "/payment_intents")).toHaveLength(1);
    expect(deps.stripe.mock.calls[1]?.[0]).toContain("/payment_intents/search?");
  });
  it("recovers a lost response by unique metadata search without recreating the intent", async () => {
    const { deps, set } = fixture(); set({ state: "uncertain" });
    deps.stripe.mockResolvedValue({ data: [intent()], has_more: false });
    await expect(runNoShowCharge(deps)).resolves.toEqual({ charged: 25 });
    expect(deps.finish).toHaveBeenCalledWith(expect.anything(), "succeeded", "pi_fixture");
    expect(deps.stripe.mock.calls[0]?.[1]).toBeUndefined();
  });
  it("multiple metadata matches cannot be reconciled automatically", async () => {
    const { deps, set } = fixture(); set({ state: "uncertain" });
    deps.stripe.mockResolvedValue({ data: [intent(), intent()], has_more: false });
    await expect(runNoShowCharge(deps)).rejects.toThrow("incertain");
    expect(deps.finish).not.toHaveBeenCalled();
  });
  it.each(["processing", "requires_action", "requires_capture"])("%s stores the intent for read-only reconciliation", async (status) => {
    const { deps } = fixture(); deps.stripe.mockResolvedValueOnce(intent(status)).mockResolvedValueOnce(intent());
    await expect(runNoShowCharge(deps)).rejects.toThrow("en cours");
    await expect(runNoShowCharge(deps)).resolves.toEqual({ charged: 25 });
    expect(deps.stripe).toHaveBeenLastCalledWith("/payment_intents/pi_fixture");
  });
  it.each(["canceled", "requires_payment_method"])("%s is retained as failed, retry only reads the same intent", async (status) => {
    const { deps } = fixture(); deps.stripe.mockResolvedValue(intent(status));
    await expect(runNoShowCharge(deps)).rejects.toThrow("échoué");
    await expect(runNoShowCharge(deps)).rejects.toThrow("échoué");
    expect(deps.stripe).toHaveBeenLastCalledWith("/payment_intents/pi_fixture");
    expect(deps.stripe.mock.calls.filter(([p]) => p === "/payment_intents")).toHaveLength(1);
  });
  it("credential rotation blocks provider access instead of charging another account", async () => {
    const { deps, set } = fixture(); set({ provider_fingerprint: "other-account" });
    await expect(runNoShowCharge(deps)).rejects.toThrow("Configuration"); expect(deps.stripe).not.toHaveBeenCalled();
  });
  it.each([{ amount: 2600 }, { currency: "usd" }, { customer: "cus_other" }, { metadata: { reservation_id: "other" } }])("rejects mismatched Stripe identity or amount %j", async (change) => {
    const { deps } = fixture(); deps.stripe.mockResolvedValue({ ...intent(), ...change });
    await expect(runNoShowCharge(deps)).rejects.toThrow("incertain");
    expect(deps.finish).toHaveBeenLastCalledWith(expect.anything(), "uncertain", null);
  });
  it("database failure after Stripe success is recovered without another creation", async () => {
    const { deps } = fixture(); deps.finish.mockRejectedValueOnce(new Error("database down"));
    await expect(runNoShowCharge(deps)).rejects.toThrow("database down");
    deps.stripe.mockResolvedValue({ data: [intent()], has_more: false });
    await expect(runNoShowCharge(deps)).resolves.toEqual({ charged: 25 });
    expect(deps.stripe.mock.calls.filter(([p]) => p === "/payment_intents")).toHaveLength(1);
  });
  it("retains a verified intent returned inside a Stripe decline error", async () => {
    const { deps } = fixture();
    deps.stripe.mockRejectedValue(Object.assign(new Error("decline"), { paymentIntent: intent("requires_payment_method") }));
    await expect(runNoShowCharge(deps)).rejects.toThrow("échoué");
    expect(deps.finish).toHaveBeenCalledWith(expect.anything(), "failed", "pi_fixture");
  });
  it("zero-fee absence does not call Stripe", async () => {
    const { deps } = fixture(); deps.claim.mockResolvedValue({ created: false, attempt: null, charged: 0 });
    await expect(runNoShowCharge(deps)).resolves.toEqual({ charged: 0 }); expect(deps.stripe).not.toHaveBeenCalled();
  });
});
describe("reservation display and transitions", () => {
  it("serializes useful data and card presence without Stripe identifiers", () => {
    const row = { id: "id", restaurant_id: "r", customer_name: "Alice", phone: "0102030405", email: null, party_size: 2, starts_at: "2026-12-05T12:00:00Z", notes: "Fenêtre", status: "confirmed", no_show_fee: 25, charged_amount: null, created_at: "now", updated_at: "now", stripe_customer: "private", payment_method: "private", setup_intent: "private", charge_ref: "private" };
    const dto = reservationDisplay(row, true);
    expect(dto).toMatchObject({ customer_name: "Alice", notes: "Fenêtre", has_card: true, no_show_fee: 25 });
    for (const key of ["stripe_customer", "payment_method", "setup_intent", "charge_ref"]) expect(dto).not.toHaveProperty(key);
  });
  it.each(["seated", "cancelled"] as const)("allows confirmed → %s only", (next) => {
    expect(() => assertReservationTransition("confirmed", next)).not.toThrow();
    for (const current of ["pending_card", "cancelled", "no_show", "seated"]) expect(() => assertReservationTransition(current, next)).toThrow();
  });
  it("rejects forged scope, fee, role or unsupported status", () => {
    for (const extra of [{ restaurantId: "other" }, { role: "manager" }, { no_show_fee: 0 }]) {
      expect(reservationStatusInput.safeParse({ id: original.id, status: "seated", ...extra }).success).toBe(false);
    }
    expect(reservationStatusInput.safeParse({ id: original.id, status: "no_show" }).success).toBe(false);
  });
});