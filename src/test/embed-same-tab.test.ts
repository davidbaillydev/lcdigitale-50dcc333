import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const widgetSrc = readFileSync("scripts/embed.src.js", "utf8");
const widgetServed = readFileSync("public/embed.js", "utf8");
const section = readFileSync("src/components/EmbedButtonSection.tsx", "utf8");
const lib = readFileSync("src/lib/embed.ts", "utf8");

// Règle : partir du bouton « Commander en ligne » ne doit jamais ouvrir la
// plateforme dans un nouvel onglet, quel que soit l'écran.
describe("entrée de commande : toujours dans le même onglet", () => {
  it("le widget n'ouvre pas de nouvel onglet (source et fichier servi)", () => {
    // Execute both versions: minification may rename the URL variable.
    for (const source of [widgetSrc, widgetServed]) {
      const script = {
        src: "https://restaurant.lcdigitale.fr/embed.js",
        getAttribute: (name: string) => name === "data-restaurant" ? "chick-n-co" : null,
      };
      const top = { location: "https://restaurant.example" };
      const window: { top: typeof top; addEventListener: ReturnType<typeof vi.fn>; open: ReturnType<typeof vi.fn>; LCDigitale?: { open: (slug: string) => void } } = {
        top, addEventListener: vi.fn(), open: vi.fn(),
      };
      runInNewContext(source, {
        window,
        document: { currentScript: script, body: {}, querySelectorAll: () => [script] },
        navigator: { cookieEnabled: false },
        location: { hostname: "restaurant.example" },
        URL,
        // No remote request or asynchronous DOM mounting in this unit test.
        fetch: vi.fn(() => new Promise(() => {})),
      });
      expect(window.LCDigitale).toBeDefined();
      window.LCDigitale?.open("chick-n-co");
      expect(top.location).toBe("https://restaurant.lcdigitale.fr/chick-n-co?src=embed");
      expect(window.open).not.toHaveBeenCalled();
    }
  });

  it("le lien simple fourni au restaurant ne force pas un nouvel onglet", () => {
    expect(section).not.toContain('target="_blank"');
    expect(section).toContain('<a href="${link}">Commander en ligne</a>');
  });

  it("openTop tente le même onglet avant tout nouvel onglet", () => {
    const sameTab = lib.indexOf("t.location.href = url");
    expect(sameTab).toBeGreaterThan(-1);
    expect(sameTab).toBeLessThan(lib.indexOf('"_blank"'));
  });
});
