import { describe, expect, it, vi } from "vitest";
import { aggregateKaito, kaitoWindow, type KaitoReport } from "@/lib/kaito-manager";
const state = vi.hoisted(() => ({ payload: null as unknown, fail: false }));
vi.mock("@lovable.dev/ai-gateway", () => ({ streamResponse: async (payload: unknown) => {
  state.payload = payload;
  return { async *[Symbol.asyncIterator]() {
    yield { type: "response.output_text.delta", delta: "Bilan" };
    if (state.fail) throw new Error("interrupted");
    yield { type: "response.completed" };
  } };
} }));
import { streamKaitoAnalysis } from "@/lib/kaito-analysis.server";
const metrics = aggregateKaito([], "EUR", "2026-12-06", "2026-12-06");
const report: KaitoReport = { restaurant: { name: "Restaurant", slug: "private-slug", logo: "https://example.org/private-logo.png" }, currency: "EUR", currencies: ["EUR"], window: kaitoWindow("today", new Date("2026-12-06T12:00:00Z")), current: metrics, previous: metrics, generatedAt: "2026-12-06" };
describe("KAITO aggregate-only inference", () => {
  it("sends aggregate facts without restaurant configuration, order references or tools", async () => {
    state.fail = false;
    const response = await streamKaitoAnalysis(report, "Bilan de cette période");
    const body = await response.text();
    const payload = JSON.stringify(state.payload);
    expect(payload).toContain('\\"orders\\":0');
    expect(payload).not.toContain("private-slug");
    expect(payload).not.toContain("private-logo");
    expect(payload).not.toContain('"tools":');
    expect(body).toContain('"type":"done"');
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
  it("keeps partial output and reports stream failure without replay", async () => {
    state.fail = true;
    const text = await (await streamKaitoAnalysis(report, "Bilan")).text();
    expect(text).toContain('"text":"Bilan"');
    expect(text).toContain('"type":"error"');
    expect(text).not.toContain('"type":"done"');
  });
});