import { describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ rpc: vi.fn(), update: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  let validate = (d: unknown) => d;
  const b = { middleware: () => b, inputValidator: (fn: typeof validate) => { validate = fn; return b; }, handler: (h: (d: unknown) => unknown) => async (args: { data: unknown; context: unknown }) => h({ ...args, data: validate(args.data) }) };
  return b;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: () => {
  const q = { select: () => q, eq: () => q, single: async () => ({ data: { config: { marketing: { autoDiscounts: [{ id: "c-email", enabled: true, campaignOnly: true, name: "E-mail", kind: "percent", value: 10, paymentMethod: "card" }] } } } }),
    update: (value: unknown) => { m.update(value); return { eq: async () => ({ error: null }) }; } };
  return q;
} } }));
import { saveMarketing } from "@/lib/marketing.functions";

it("enregistrer les promotions habituelles conserve les offres e-mail isolées", async () => {
  m.rpc.mockResolvedValue({ data: true });
  const invoke = saveMarketing as unknown as (args: { data: unknown; context: unknown }) => Promise<unknown>;
  await invoke({ data: { restaurantId: "00000000-0000-4000-8000-000000000001", marketing: {
    announcement: { enabled: false, text: "" }, firstOrder: { enabled: false, kind: "percent", value: 0, minOrder: 0 },
    autoDiscounts: [{ id: "r-local", enabled: true, name: "Local", kind: "fixed", value: 2 }],
  } }, context: { userId: "agency", supabase: { rpc: m.rpc } } });
  const saved = m.update.mock.calls[0]?.[0] as { config: { marketing: { autoDiscounts: { id: string }[] } } };
  expect(saved.config.marketing.autoDiscounts.map((a) => a.id)).toEqual(["r-local", "c-email"]);
});
