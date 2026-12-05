import { describe, it, expect } from "vitest";
import { retainUntil } from "@/lib/pos-vault.server";
import { buildAuditorDossier } from "@/lib/pos-vault-dossier";

describe("coffre-fort archives", () => {
  it("verrouille 6 ans", () => { expect(retainUntil(new Date("2026-12-05T10:00:00Z")).toISOString()).toBe("2032-12-05T10:00:00.000Z"); });
  it("échappe le contenu du dossier", () => {
    const html = buildAuditorDossier("<b>X</b>", [{ id: "1", kind: "month", period: "2026-11", createdAt: "2026-12-01T00:00:00Z", hash: "abc", retainUntil: "2032-12-01T00:00:00Z", archiveUrl: "https://v/a?x=1&y=2", sealUrl: "https://v/s" }], new Date());
    expect(html).not.toContain("<b>X</b>"); expect(html).toContain("x=1&amp;y=2");
  });
});
