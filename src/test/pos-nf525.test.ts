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
