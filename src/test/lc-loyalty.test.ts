import { describe, expect, it } from "vitest";
import { featuresOf } from "@/lib/features";
import { cardToken, loyaltyProgramName, loyaltyRedemption, loyaltySettings, phoneKey, pointsEarned, pointsValue, loyaltyCardProvider } from "@/lib/loyalty";

const s = loyaltySettings({});

describe("LC Loyalty", () => {
  it("module payant désactivé par défaut", () => {
    expect(featuresOf({}).loyalty).toBe(false);
    expect(featuresOf({ loyalty: true }).loyalty).toBe(true);
  });
  it("1 point par euro payé, hors frais, arrondi à l'inférieur", () => {
    expect(pointsEarned(23.9, s)).toBe(23);
    expect(pointsEarned(-5, s)).toBe(0);
  });
  it("100 points = 5 €", () => expect(pointsValue(130, s)).toBe(6.5));
  it("cagnotte utilisable dès le minimum, plafonnée au montant dû", () => {
    expect(loyaltyRedemption(99, 20, s, 0)).toBeNull();
    expect(loyaltyRedemption(300, 20, s, 0)).toEqual({ points: 300, discount: 15 });
    expect(loyaltyRedemption(1000, 20, s, 0)).toEqual({ points: 400, discount: 20 });
  });
  it("non cumulable avec une remise sauf réglage contraire", () => {
    expect(loyaltyRedemption(300, 20, s, 2)).toBeNull();
    expect(loyaltyRedemption(300, 20, { ...s, stackWithPromo: true }, 2)).toEqual({ points: 300, discount: 15 });
  });
  it("cagnotte réservée à la carte bancaire pour tous les restaurants, cumul inchangé", () => {
    const c = loyaltySettings({ cardOnly: false });
    expect(c.cardOnly).toBe(true);
    expect(loyaltySettings(null).cardOnly).toBe(true);
    expect(loyaltyRedemption(300, 20, c, 0, false)).toBeNull();
    expect(loyaltyRedemption(300, 20, { ...s, cardOnly: false }, 0, false)).toBeNull();
    expect(loyaltyRedemption(300, 20, c, 0, true)).toEqual({ points: 300, discount: 15 });
    expect(pointsEarned(20, c)).toBe(20);
    expect(loyaltyCardProvider("stripe") && loyaltyCardProvider("mollie")).toBe(true);
    expect(loyaltyCardProvider("paypal") || loyaltyCardProvider("lyra") || loyaltyCardProvider(null)).toBe(false);
  });
  it("téléphone normalisé et jeton extrait d'un QR", () => {
    expect(phoneKey("+33 6 12 34 56 78")).toBe(phoneKey("06.12.34.56.78"));
    const t = "a".repeat(32);
    expect(cardToken(`https://x.fr/resto/fidelite/${t}`)).toBe(t);
    expect(cardToken("court")).toBeNull();
  });
  it("nom du programme personalisé par établissement, sinon nom du restaurant", () => {
    expect(loyaltyProgramName("Tacos House", "")).toBe("Fidélité Tacos House");
    expect(loyaltyProgramName("Tacos House", undefined)).toBe("Fidélité Tacos House");
    expect(loyaltyProgramName("Tacos House", "  Le Club Tacos House  ")).toBe("Le Club Tacos House");
    expect(loyaltySettings({}).label).toBe("");
  });
});
