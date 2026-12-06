import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { readKaitoReport, authenticateKaito } from "@/lib/kaito-manager.server";

function fakeDb(allowed: boolean) {
  let orderReads = 0;
  const db = {
    rpc: async () => ({ data: allowed, error: null }),
    from: (table: string) => {
      if (table === "orders") orderReads++;
      const query = Object.assign(Promise.resolve({ data: [], error: null }), {
        select: () => query, eq: () => query, gte: () => query, lte: () => query, order: () => query, limit: () => query, gt: () => query,
        maybeSingle: async () => ({ data: { id: "restaurant", name: "Restaurant", slug: "restaurant", logo_url: null, config: { currency: "EUR" } }, error: null }),
      });
      return query;
    },
  } as unknown as SupabaseClient<Database>;
  return { db, reads: () => orderReads };
}
describe("KAITO access boundaries", () => {
  it("refuses kitchen, cashier and unrelated callers before reading orders", async () => {
    for (const actor of ["kitchen", "cashier", "outsider"]) {
      const fixture = fakeDb(false);
      await expect(readKaitoReport(fixture.db, actor, { slug: "restaurant", period: "7" })).rejects.toThrow(/gérant/);
      expect(fixture.reads()).toBe(0);
    }
  });
  it("allows verified manager/agency without returning raw data", async () => {
    const fixture = fakeDb(true);
    const result = await readKaitoReport(fixture.db, "manager", { slug: "restaurant", period: "7" });
    expect(fixture.reads()).toBe(1);
    expect(result.current.orders).toBe(0);
    expect(Object.keys(result.restaurant)).toEqual(["name", "slug", "logo"]);
    expect(Object.keys(result)).not.toContain("rows");
  });
  it("rejects unauthenticated streaming requests", async () => {
    await expect(authenticateKaito(new Request("https://example.org/api/kaito-manager"))).rejects.toThrow(/Connexion/);
  });
});