import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { prepareLivreur } from "../../scripts/prepare-android-livreur.mjs";

describe("Application Android LC Livreur", () => {
  it("prépare son identifiant et son écran sans toucher à LC Cuisine", () => {
    const root = mkdtempSync(join(tmpdir(), "lc-livreur-test-"));
    try {
      mkdirSync(join(root, "android/app/src/main/res/values"), { recursive: true });
      writeFileSync(join(root, "capacitor.livreur.config.json"), readFileSync("capacitor.livreur.config.json", "utf8"));
      writeFileSync(join(root, "android/app/src/main/res/values/strings.xml"), readFileSync("android/app/src/main/res/values/strings.xml", "utf8"));
      prepareLivreur(root);
      const config = JSON.parse(readFileSync(join(root, "capacitor.config.json"), "utf8"));
      expect(config.appId).toBe("fr.lcdigitale.livreur");
      expect(config.server.url).toBe("https://restaurant.lcdigitale.fr/livreur");
      expect(readFileSync(join(root, "android/app/src/main/res/values/strings.xml"), "utf8")).toContain('<string name="app_name">LC Livreur</string>');
      expect(JSON.parse(readFileSync("capacitor.config.json", "utf8")).appId).toBe("fr.lcdigitale.cuisine");
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
  it("laisse Google Maps, Waze et le téléphone s'ouvrir hors de l'application", () => {
    const config = JSON.parse(readFileSync("capacitor.livreur.config.json", "utf8"));
    expect(config.server.allowNavigation).not.toContain("*");
    expect(config.server.allowNavigation.every((h: string) => h.endsWith("lcdigitale.fr"))).toBe(true);
  });
  it("signe les paquets Play Store avec la clef de publication, jamais celle de test", () => {
    const workflow = readFileSync(".github/workflows/android-play-aab.yml", "utf8");
    expect(workflow).toContain("bundleRelease");
    expect(workflow).toContain("-PlcVersionCode=");
    expect(workflow).toContain('"cuisine","borne","livreur"');
    expect(workflow).not.toContain("assembleDebug");
  });
});
