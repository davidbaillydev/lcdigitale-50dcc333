import { describe, expect, it } from "vitest";
import { signArchive, verifyArchiveSignature } from "@/lib/pos-archive-sign.server";
import { correctionTicketLines } from "@/lib/pos-print";
import { duePeriods } from "@/lib/pos-archive.server";
import { checkPosSnapshot, type PosSnapshot } from "@/lib/pos-fiscal.server";
import { sha256, ZERO_HASH } from "@/lib/pos-integrity";

describe("NF525 signed archives", () => {
  it("verifies an untouched archive and rejects a modified one", () => {
    const s = signArchive("archive", "test-secret");
    expect(verifyArchiveSignature("archive", s.signature, s.publicKeyPem)).toBe(true);
    expect(verifyArchiveSignature("archivE", s.signature, s.publicKeyPem)).toBe(false);
  });
  it("archives the previous Paris month, and the previous year in January", () => {
    expect(duePeriods(new Date("2026-12-01T03:30:00Z"))).toEqual({ month: "2026-11", year: null });
    expect(duePeriods(new Date("2027-01-01T03:30:00Z"))).toEqual({ month: "2026-12", year: "2026" });
  });
});

describe("NF525 correction receipt", () => {
  it("prints a negative ticket referencing the original", () => {
    const lines = correctionTicketLines({ name: "Shop" }, { label: "AN-3", originalNumber: 41, at: "2026-12-05T12:00:00Z", reason: "Erreur", total: -12.5, vat: [{ rate: 10, ht: -11.36, vat: -1.14, ttc: -12.5 }], payments: [{ method: "cash", amount: -12.5 }], gtPerpetual: 100, software: "LC-CAISSE 1.0.0", hash: "a".repeat(64) });
    expect(lines).toContain("TICKET D'ANNULATION");
    expect(lines).toContain("N° AN-3");
    expect(lines).toContain("Annule le ticket N° 41");
    expect(lines.some((l) => l.startsWith("TOTAL TTC") && l.includes("-12,50"))).toBe(true);
  });
});

describe("NF525 chain verification", () => {
  const head = { starts_at: "", legacy_last_number: 0, receipt_number: 0, receipt_hash: ZERO_HASH, event_number: 0, event_hash: ZERO_HASH };
  const base = (extra: Partial<PosSnapshot>): PosSnapshot => ({ version: "v", capturedAt: "", restaurant: { id: "r", name: "R", slug: "r", address: null, legal: null }, head, receipts: [], jet: [], sessions: [], cashEvents: [], legacyReceipts: [], ...extra });
  it("accepts a valid correction chain and detects tampering", async () => {
    const payload = '{"total":-5}'; const hash = await sha256(ZERO_HASH + "\n" + payload);
    const ok = base({ head: { ...head, correction_number: 1, correction_hash: hash }, corrections: [{ sequence: 1, previous_hash: ZERO_HASH, hash, payload_text: payload }] });
    expect(await checkPosSnapshot(ok)).toBe(true);
    expect(await checkPosSnapshot({ ...ok, corrections: [{ sequence: 1, previous_hash: ZERO_HASH, hash, payload_text: '{"total":-1}' }] })).toBe(false);
  });
});

import { nextTrainingNumber, trainingTicketLines } from "@/lib/pos-offline";
import { posRegisterScreen } from "@/lib/pos-register";
describe("NF525 training mode", () => {
  it("lets a cashier train without an open session while real sales still need one", () => {
    expect(posRegisterScreen({ training: false, hasSession: false, canManage: false })).toBe("closed-cashier");
    expect(posRegisterScreen({ training: true, hasSession: false, canManage: false })).toBe("register");
    expect(posRegisterScreen({ training: false, hasSession: false, canManage: true })).toBe("open-session");
    expect(posRegisterScreen({ training: true, hasSession: false, canManage: true })).toBe("register");
    expect(posRegisterScreen({ training: false, hasSession: true, canManage: false })).toBe("register");
  });
  it("numbers training tickets F-n apart from fiscal tickets and marks them non-fiscal", () => {
    const m = new Map<string, string>(); const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    expect(nextTrainingNumber("r", store)).toBe("F-1");
    expect(nextTrainingNumber("r", store)).toBe("F-2");
    const lines = trainingTicketLines("Shop", "F-2", "2026-12-05T12:00:00Z", ["1 x Kebab"], "TOTAL", []);
    expect(lines).toContain("*** MODE FORMATION ***");
    expect(lines).toContain("NE VAUT PAS TICKET DE CAISSE");
  });
});
import { storeArchiveCopy } from "@/lib/pos-archive.server";
describe("NF525 external archive copy", () => {
  it("writes archive and seal without overwrite and reports failure", async () => {
    const calls: { path: string; upsert: boolean }[] = []; let fail = false;
    const admin = { storage: { from: () => ({ upload: async (path: string, _b: Blob, o: { upsert: boolean }) => { calls.push({ path, upsert: o.upsert }); return { error: fail ? new Error("x") : null }; } }) } } as never;
    const seal = { hash: "h", signature: "s", keyId: "k", publicKeyPem: "p", kind: "month", periodKey: "2026-11" };
    expect(await storeArchiveCopy(admin, "r", "a", "{}", seal)).toBe("pos-fiscal-archives/r/a.json");
    expect(calls.map((c) => c.path)).toEqual(["r/a.json", "r/a.seal.json"]);
    expect(calls.every((c) => c.upsert === false)).toBe(true);
    fail = true; expect(await storeArchiveCopy(admin, "r", "b", "{}", seal)).toBeNull();
  });
});
