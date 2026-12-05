import { describe, expect, it } from "vitest";
import { promoDateIso, promoInputDate } from "@/lib/promo-dates";

describe("dates des promotions en heure de Paris", () => {
  it.each([
    ["2026-07-10", "2026-07-09T22:00:00.000Z"],
    ["2026-01-10", "2026-01-09T23:00:00.000Z"],
  ])("conserve le jour saisi (%s)", (date, iso) => {
    expect(promoDateIso(date)).toBe(iso);
    expect(promoInputDate(iso)).toBe(date);
  });

  it("borne la fin à la dernière seconde du jour local", () => {
    expect(promoDateIso("2026-07-10", true)).toBe("2026-07-10T21:59:59.000Z");
  });
});
