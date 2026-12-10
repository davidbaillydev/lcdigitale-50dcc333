import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), update: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  let validate = (data: unknown) => data;
  const builder = { middleware: () => builder, inputValidator: (fn: typeof validate) => { validate = fn; return builder; }, handler: (fn: (args: unknown) => unknown) => (args: { data: unknown; context: unknown }) => fn({ ...args, data: validate(args.data) }) };
  return builder;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.from } }));
import { setInlineMeatStock } from "@/lib/stock-meats.functions";

const restaurantId = "00000000-0000-4000-8000-000000000002";
const userId = "00000000-0000-4000-8000-000000000003";
const data = { restaurantId, productId: "sandwich", groupId: "viande", choiceId: "kebab", available: false };
type Invoke = (args: { data: unknown; context: unknown }) => Promise<unknown>;
const invoke = () => (setInlineMeatStock as unknown as Invoke)({ data, context: { userId, supabase: { rpc: mocks.rpc } } });

describe("Inline meat stock permissions", () => {
  beforeEach(() => vi.resetAllMocks());
  it("refuses a caller without restaurant access before any privileged read or write", async () => {
    mocks.rpc.mockResolvedValue({ data: false, error: null });
    await expect(invoke()).rejects.toThrow("Accès aux ruptures refusé.");
    expect(mocks.rpc).toHaveBeenCalledWith("can_access_restaurant", { _user_id: userId, _restaurant_id: restaurantId });
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("writes only the selected meat availability with a concurrent-menu guard", async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    const menu = [{ id: "plats", label: "Plats", items: [{ id: "sandwich", name: "Sandwich", price: 8, options: [{ id: "viande", label: "2 viandes", min: 2, max: 2, choices: [{ id: "kebab", label: "Kebab" }, { id: "poulet", label: "Poulet", price: 1 }] }] }] }];
    const filters = vi.fn();
    const chain = { eq: (key: string, value: string) => { filters(key, value); return chain; }, select: () => chain, maybeSingle: async () => ({ data: { id: restaurantId }, error: null }) };
    mocks.update.mockReturnValue(chain);
    mocks.from.mockReturnValue({ select: () => ({ eq: () => ({ single: async () => ({ data: { menu, menu_key: "vierge", updated_at: "unchanged" }, error: null }) }) }), update: mocks.update });
    await expect(invoke()).resolves.toEqual({ ok: true });
    expect(mocks.update).toHaveBeenCalledWith({ menu: [{ ...menu[0], items: [{ ...menu[0]?.items[0], options: [{ ...menu[0]?.items[0]?.options[0], choices: [{ id: "kebab", label: "Kebab", soldOut: true }, { id: "poulet", label: "Poulet", price: 1 }] }] }] }] });
    expect(filters).toHaveBeenCalledWith("updated_at", "unchanged");
  });
});