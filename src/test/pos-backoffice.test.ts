import { describe, it, expect } from "vitest";
import { posGrandTotals, isLogEvent } from "@/lib/pos-backoffice";

describe("posGrandTotals", () => {
  const now = new Date("2026-12-05T18:00:00Z");
  it("cumule hors annulations avec périodes de Paris", () => {
    const t = posGrandTotals([
      { created_at: "2026-12-05T10:00:00Z", total: 10, status: "completed" },
      { created_at: "2026-12-04T23:30:00Z", total: 5, status: "completed" }, // 5 déc. à Paris
      { created_at: "2026-11-30T10:00:00Z", total: 20, status: "completed" },
      { created_at: "2025-06-01T10:00:00Z", total: 100, status: "completed" },
      { created_at: "2026-12-05T11:00:00Z", total: 7, status: "cancelled" },
    ], now);
    expect(t).toEqual({ perpetual: 135, perpetualCount: 4, cancelled: 7, day: 15, month: 15, year: 35 });
  });
  it("exclut ventes et remises du journal technique", () => {
    expect(isLogEvent("sale")).toBe(false); expect(isLogEvent("discount")).toBe(false); expect(isLogEvent("close_z")).toBe(true);
  });
});
