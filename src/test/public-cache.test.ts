import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const banner = readFileSync("src/routes/api/public/restaurant-banner/$id.ts", "utf8");
const photos = readFileSync("src/routes/api/public/menu-photo.$restaurantId.$file.ts", "utf8");
const bannerView = readFileSync("src/components/RestaurantBanner.tsx", "utf8");
const uploads = readFileSync("src/lib/restaurant-banner.functions.ts", "utf8");
const restaurants = readFileSync("src/lib/restaurants.functions.ts", "utf8");
const restaurantQuery = readFileSync("src/lib/restaurant-query.ts", "utf8");

describe("cache des images publiques", () => {
  it("garde les photos de plats immuables pendant un an", () => {
    expect(photos).toContain('"Cache-Control": "public, max-age=31536000, immutable"');
  });

  it("met aussi les bannières image et vidéo en cache pendant un an", () => {
    expect(banner).toContain('"Cache-Control": "public, max-age=31536000, immutable"');
    expect(banner).not.toContain('"Cache-Control": wantVideo');
  });

  it("change l’URL et le nom du fichier à chaque nouvelle bannière", () => {
    expect(uploads).toContain("bannerPath = `${data.restaurantId}/${crypto.randomUUID()}.jpg`");
    expect(bannerView).toContain("?v=${encodeURIComponent(restaurant.brand.bannerPath)}");
  });

  it("mutualise les cartes publiques pendant cinq minutes maximum", () => {
    expect(restaurants).toContain('setResponseHeader("Cache-Control", "public, max-age=300, s-maxage=300")');
    expect(restaurantQuery).toContain("staleTime: 5 * 60_000");
  });

  it("ne met jamais en cache l’état de pause des commandes", () => {
    expect(restaurants).toContain('setResponseHeader("Cache-Control", "no-store")');
  });
});
