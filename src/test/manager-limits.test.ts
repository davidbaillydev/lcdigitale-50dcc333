import { describe, expect, it } from "vitest";
import { assertManualDiscountCap } from "@/lib/pos-access";
import { assertLoyaltyAdjustAllowed } from "@/lib/loyalty";
import { directDiscount } from "@/lib/pos-register";

describe("Gérant : crédit de points fidélité", () => {
  it("refuse qu'un gérant crédite des points", () => {
    expect(() => assertLoyaltyAdjustAllowed(500, false)).toThrow(/Seule l'agence/);
  });
  it("autorise un gérant à retirer des points", () => {
    expect(() => assertLoyaltyAdjustAllowed(-500, false)).not.toThrow();
  });
  it("autorise l'agence à créditer des points", () => {
    expect(() => assertLoyaltyAdjustAllowed(500, true)).not.toThrow();
  });
});

describe("Gérant : remise manuelle en caisse", () => {
  it("refuse une remise de 60 % pour un gérant", () => {
    const d = directDiscount(20, { type: "percent", value: 60, reason: "test" });
    expect(() => assertManualDiscountCap(20, d, false)).toThrow(/50 %/);
  });
  it("refuse une remise en euros supérieure à la moitié du ticket", () => {
    const d = directDiscount(20, { type: "fixed", value: 10.01, reason: "test" });
    expect(() => assertManualDiscountCap(20, d, false)).toThrow(/50 %/);
  });
  it("accepte exactement 50 % pour un gérant", () => {
    const d = directDiscount(20, { type: "percent", value: 50, reason: "test" });
    expect(() => assertManualDiscountCap(20, d, false)).not.toThrow();
  });
  it("laisse l'agence dépasser 50 %", () => {
    const d = directDiscount(20, { type: "percent", value: 100, reason: "test" });
    expect(() => assertManualDiscountCap(20, d, true)).not.toThrow();
  });
});
