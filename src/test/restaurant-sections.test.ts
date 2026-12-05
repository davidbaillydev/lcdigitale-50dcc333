import { describe, expect, it } from "vitest";
import { featuresOf } from "@/lib/features";
import { canSeeDisplayScreens, canSeeLoyalty } from "@/lib/restaurant-sections";

describe("sections Fidélité et Écrans de suivi", () => {
  it("restent masquées tant que le module n'est pas activé", () => {
    const f = featuresOf(null);
    expect(canSeeDisplayScreens("manager", f)).toBe(false);
    expect(canSeeLoyalty("manager", f)).toBe(false);
    expect(canSeeDisplayScreens("agency", featuresOf({ display: false, loyalty: false }))).toBe(false);
    expect(canSeeLoyalty("agency", featuresOf({ display: false, loyalty: false }))).toBe(false);
  });

  it("s'affichent pour le gérant et l'agence quand le module est activé", () => {
    const f = featuresOf({ display: true, loyalty: true });
    expect(canSeeDisplayScreens("manager", f)).toBe(true);
    expect(canSeeLoyalty("manager", f)).toBe(true);
    expect(canSeeDisplayScreens("agency", f)).toBe(true);
    expect(canSeeLoyalty("agency", f)).toBe(true);
  });

  it("ne s'affichent jamais pour un compte cuisine", () => {
    const f = featuresOf({ display: true, loyalty: true });
    expect(canSeeDisplayScreens("kitchen", f)).toBe(false);
    expect(canSeeLoyalty("kitchen", f)).toBe(false);
  });

  it("n'ouvrent pas l'autre module par erreur", () => {
    const onlyDisplay = featuresOf({ display: true });
    expect(canSeeDisplayScreens("manager", onlyDisplay)).toBe(true);
    expect(canSeeLoyalty("manager", onlyDisplay)).toBe(false);
    const onlyLoyalty = featuresOf({ loyalty: true });
    expect(canSeeLoyalty("manager", onlyLoyalty)).toBe(true);
    expect(canSeeDisplayScreens("manager", onlyLoyalty)).toBe(false);
  });
});
