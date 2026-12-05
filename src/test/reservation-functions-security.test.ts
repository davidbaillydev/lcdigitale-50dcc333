import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), adminRpc: vi.fn(), adminFrom: vi.fn(), stripe: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  let validate = (d: unknown) => d;
  const builder = { middleware: () => builder, inputValidator: (v: typeof validate) => { validate = v; return builder; }, handler: (h: (args: unknown) => unknown) => async (args: { data: unknown; context: unknown }) => h({ ...args, data: validate(args.data) }) };
  return builder;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: mocks.adminRpc, from: mocks.adminFrom } }));
vi.mock("@/lib/payments.functions", () => ({ stripeCall: mocks.stripe, stripeForRestaurant: vi.fn() }));
import { chargeNoShow, listReservations, updateReservationStatus } from "@/lib/reservations.functions";
const id = "00000000-0000-4000-8000-000000000001";
const restaurant = "00000000-0000-4000-8000-000000000002";
type Invoke = (args: { data: unknown; context: unknown }) => Promise<unknown>;
const context = { userId: "verified-user", supabase: { from: mocks.from, rpc: mocks.rpc } };
function rowQuery(row: unknown, error: unknown = null) {
  const q = { select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn().mockResolvedValue({ data: row, error }) };
  q.select.mockReturnValue(q); q.eq.mockReturnValue(q); mocks.from.mockReturnValue(q); return q;
}
beforeEach(() => { vi.resetAllMocks(); rowQuery({ id, restaurant_id: restaurant, status: "confirmed", no_show_fee: 25 }); mocks.rpc.mockResolvedValue({ data: true, error: null }); mocks.adminRpc.mockResolvedValue({ error: null }); });
describe("server reservation authorization", () => {
  it.each([updateReservationStatus, chargeNoShow])("rejects outsiders before privileged reads or writes", async (fn) => {
    rowQuery(null);
    await expect((fn as unknown as Invoke)({ data: { id, ...(fn === updateReservationStatus ? { status: "seated" } : {}) }, context })).rejects.toThrow("introuvable");
    expect(mocks.adminRpc).not.toHaveBeenCalled(); expect(mocks.adminFrom).not.toHaveBeenCalled(); expect(mocks.stripe).not.toHaveBeenCalled();
  });
  it.each([updateReservationStatus, chargeNoShow])("rejects kitchen even though RLS allows reading", async (fn) => {
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name !== "is_restaurant_manager", error: null }));
    await expect((fn as unknown as Invoke)({ data: { id, ...(fn === updateReservationStatus ? { status: "cancelled" } : {}) }, context })).rejects.toThrow("gérant");
    expect(mocks.adminRpc).not.toHaveBeenCalled(); expect(mocks.stripe).not.toHaveBeenCalled();
  });
  it("fails closed on a role check error even when a true value is present", async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: { message: "failure" } });
    await expect((updateReservationStatus as unknown as Invoke)({ data: { id, status: "seated" }, context })).rejects.toThrow("refusé");
    expect(mocks.adminRpc).not.toHaveBeenCalled();
  });
  it("manager action uses verified user identity and database-derived reservation scope", async () => {
    await expect((updateReservationStatus as unknown as Invoke)({ data: { id, status: "seated" }, context })).resolves.toEqual({ status: "seated" });
    expect(mocks.rpc).toHaveBeenCalledWith("is_restaurant_manager", { _user_id: "verified-user", _restaurant_id: restaurant });
    expect(mocks.adminRpc).toHaveBeenCalledWith("change_reservation_status", { _reservation_id: id, _actor_id: "verified-user", _status: "seated" });
  });
  it("cannot inject a different actor, scope or sensitive field", async () => {
    await expect((updateReservationStatus as unknown as Invoke)({ data: { id, status: "seated", _actor_id: "agency", no_show_fee: 0 }, context })).rejects.toThrow();
    expect(mocks.from).not.toHaveBeenCalled(); expect(mocks.adminRpc).not.toHaveBeenCalled();
  });
  it("an outsider empty list never invokes the admin card query", async () => {
    const q: Record<string, unknown> = {};
    for (const name of ["select", "eq", "gte", "neq", "order"]) q[name] = vi.fn(() => q);
    q["limit"] = vi.fn().mockResolvedValue({ data: [], error: null }); mocks.from.mockReturnValue(q);
    await expect((listReservations as unknown as Invoke)({ data: { restaurantId: restaurant }, context })).resolves.toEqual([]);
    expect(mocks.adminFrom).not.toHaveBeenCalled();
  });
});