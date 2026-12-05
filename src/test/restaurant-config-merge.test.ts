import { describe, expect, it } from "vitest";
import { mergeRestaurantConfig } from "@/lib/restaurant-config-merge";

describe("fusion des réglages restaurant", () => {
  it("préserve les modules omis et leurs réglages imbriqués", () => {
    expect(
      mergeRestaurantConfig(
        {
          loyalty: { pointsPerEuro: 2, label: "Ma fidélité" },
          payments: { online: true, qr: true },
        },
        { payments: { online: false } },
      ),
    ).toEqual({
      loyalty: { pointsPerEuro: 2, label: "Ma fidélité" },
      payments: { online: false, qr: true },
    });
  });

  it("remplace les tableaux explicitement soumis", () => {
    expect(mergeRestaurantConfig({ days: [1, 2] }, { days: [3] })).toEqual({ days: [3] });
  });
});
