import { describe, it, expect, beforeEach } from "vitest";
import { flushOutbox, enqueueSale, loadOutbox, nextProvisional, offlineBlocker, type OfflineSale } from "@/lib/pos-offline";

const sale = (id: string): OfflineSale => ({ requestId: id, provisional: "HL-1", soldAt: "2026-12-05T10:00:00Z", sessionId: "s", mode: "dine_in", lines: [{ itemId: "a", sel: {}, qty: 1 }], payments: [{ method: "cash", amount: 5 }], total: 5, status: "pending", attempts: 0 });
beforeEach(() => localStorage.clear());

describe("caisse hors ligne", () => {
  it("numérotation provisoire continue", () => { expect(nextProvisional("r")).toBe("HL-1"); expect(nextProvisional("r")).toBe("HL-2"); });
  it("une même vente n'est mise en file qu'une fois", () => {
    const { status: _s, attempts: _a, ...base } = sale("x");
    enqueueSale("r", base); enqueueSale("r", base);
    expect(loadOutbox("r")).toHaveLength(1);
  });
  it("s'arrête à la première coupure en gardant l'ordre", async () => {
    let calls = 0;
    const r = await flushOutbox([sale("1"), sale("2"), sale("3")], async () => { calls++; if (calls === 2) throw new TypeError("Failed to fetch"); });
    expect(r.synced).toBe(1); expect(r.remaining.map((s) => s.requestId)).toEqual(["2", "3"]); expect(r.remaining.every((s) => s.status === "pending")).toBe(true);
  });
  it("un refus serveur est conservé pour le gérant sans bloquer la suite", async () => {
    const r = await flushOutbox([sale("1"), sale("2")], async (s) => { if (s.requestId === "1") throw new Error("Article inconnu"); });
    expect(r.synced).toBe(1); expect(r.remaining[0]).toMatchObject({ requestId: "1", status: "rejected", error: "Article inconnu" });
  });
  it("remise, fidélité et caisse fermée bloquées hors ligne", () => {
    expect(offlineBlocker({ hasDiscount: true, hasLoyalty: false, sessionId: "s" })).toMatch(/Remise/);
    expect(offlineBlocker({ hasDiscount: false, hasLoyalty: true, sessionId: "s" })).toMatch(/Fidélité/);
    expect(offlineBlocker({ hasDiscount: false, hasLoyalty: false, sessionId: null })).toMatch(/fermée/);
    expect(offlineBlocker({ hasDiscount: false, hasLoyalty: false, sessionId: "s" })).toBeNull();
  });
});
