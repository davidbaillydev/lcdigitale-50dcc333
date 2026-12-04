import { describe, expect, it } from "vitest";
import { resolveDiscount } from "@/lib/promo.server";
import { campaignOffer, campaignOfferUrl, type Marketing } from "@/lib/promo";

const marketing: Marketing = { autoDiscounts: [
  { id: "c-email", enabled: true, campaignOnly: true, channels: ["web"], name: "Exclusivité en ligne", kind: "percent", value: 10, paymentMethod: "card" },
  { id: "r-comptoir", enabled: true, name: "Offre comptoir", kind: "fixed", value: 2, paymentMethod: "all" },
] };
const restaurant = { id: "restaurant", config: { marketing } };
const opts = { channel: "web" as const, lines: [{ id: "dish", total: 40 }], categoryIdOf: () => "plats" };

describe("remise de campagne recalculée côté serveur", () => {
  it("n'accorde la remise e-mail CB qu'au lien et au paiement carte", async () => {
    expect(await resolveDiscount({}, restaurant, 40, { ...opts, offerId: "c-email", paymentMethod: "card" })).toMatchObject({ discount: 4, code: "AUTO-c-email" });
    const other = await resolveDiscount({}, restaurant, 40, { ...opts, offerId: "c-email", paymentMethod: "other" });
    expect(other.discount).toBe(2);
    expect(other.code).toBe("AUTO-r-comptoir");
    expect(other.error).toBeUndefined();
  });
  it("n'expose pas l'offre e-mail aux visiteurs sans le lien", async () => {
    expect((await resolveDiscount({}, restaurant, 40, { ...opts, paymentMethod: "card" })).discount).toBe(2);
    expect(campaignOffer(marketing, "c-email")?.name).toBe("Exclusivité en ligne");
    expect(campaignOffer(marketing, "r-comptoir")).toBeUndefined();
  });
  it("construit un lien direct vers la carte, sans code promo", () => {
    expect(campaignOfferUrl("https://restaurant.lcdigitale.fr/", "woknsushi", "c-email")).toBe("https://restaurant.lcdigitale.fr/woknsushi?offre=c-email");
  });
});
