import { describe, expect, it, vi, beforeEach } from "vitest";
import { allowsRestaurantLevel, restaurantRole, managesRestaurant, usesPos } from "@/lib/staff-access";
import { featuresOf } from "@/lib/features";
import { canSeeLoyalty, canSeeDisplayScreens } from "@/lib/restaurant-sections";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  let validate = (d: unknown) => d;
  const builder = { middleware: () => builder, inputValidator: (v: typeof validate) => { validate = v; return builder; }, handler: (h: (args: unknown) => unknown) => async (args: { data: unknown; context: unknown }) => h({ ...args, data: validate(args.data) }) };
  return builder;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: mocks.from } }));
import { openPosSession, closePosSession, getPosClosures, getPosState, createPosOrder, getPosReceipts } from "@/lib/pos-register.functions";
import { addPosCashMovement, voidPosSale, parkPosCart } from "@/lib/pos-operations.functions";
const rid = "00000000-0000-4000-8000-000000000001";
const sid = "00000000-0000-4000-8000-000000000002";
const context = { userId: "cashier-user", supabase: { rpc: mocks.rpc } };
type Invoke = (args: { data: unknown; context: unknown }) => Promise<unknown>;
const invoke = (fn: unknown, data: unknown) => (fn as Invoke)({ data, context });
function query(data: unknown) {
  const q: Record<string, unknown> = {};
  for (const key of ["select", "eq", "is", "order", "range", "limit"]) q[key] = vi.fn(() => q);
  q["maybeSingle"] = vi.fn(async () => ({ data, error: null }));
  q["single"] = vi.fn(async () => ({ data, error: null }));
  q["then"] = (resolve: (v: unknown) => unknown) => resolve({ data, error: null, count: 0 });
  return q;
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.rpc.mockImplementation(async (name: string) => ({ data: name === "can_use_pos", error: null }));
});
describe("cashier limits", () => {
  it("can enter the register, but not kitchen, manager or agency pages", () => {
    expect(allowsRestaurantLevel("cashier", "cashier")).toBe(true);
    expect(usesPos("cashier")).toBe(true);
    expect(allowsRestaurantLevel("cashier", "kitchen")).toBe(false);
    expect(allowsRestaurantLevel("cashier", "manager")).toBe(false);
    expect(allowsRestaurantLevel("cashier", "agency")).toBe(false);
    expect(managesRestaurant("cashier")).toBe(false);
  });
  it("never exposes loyalty or display administration to a cashier", () => {
    const f = featuresOf({ loyalty: true, display: true });
    expect(canSeeLoyalty("cashier", f)).toBe(false);
    expect(canSeeDisplayScreens("cashier", f)).toBe(false);
  });
  it("recognizes cashier without promoting it to manager", () => {
    expect(restaurantRole(false, ["cashier"])).toBe("cashier");
    expect(restaurantRole(false, ["cashier", "manager"])).toBe("manager");
    expect(restaurantRole(true, ["cashier"])).toBe("agency");
    expect(usesPos("kitchen")).toBe(false);
  });
  it.each([
    [openPosSession, { restaurantId: rid, openingFloat: 0 }],
    [closePosSession, { restaurantId: rid, countedCash: 0 }],
    [getPosClosures, { restaurantId: rid }],
    [addPosCashMovement, { restaurantId: rid, requestId: sid, kind: "in", amount: 10, reason: "test" }],
    [voidPosSale, { restaurantId: rid, orderId: sid, requestId: sid, reason: "test" }],
  ])("denies a manager-only operation before privileged access", async (fn, data) => {
    await expect(invoke(fn, data)).rejects.toThrow("gérant");
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it("rejects manual discount on a cashier sale before insertion", async () => {
    mocks.from.mockReturnValue(query({ id: rid, enabled_features: { pos: true } }));
    await expect(invoke(createPosOrder, { restaurantId: rid, requestId: sid, mode: "pickup", lines: [{itemId:"plat",qty:1,sel:{}}], discount: {type:"percent",value:10,reason:"test"}, payments:[{method:"cash",amount:9}] })).rejects.toThrow("remises manuelles");
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });
  it("rejects manual discount in a parked cashier cart", async () => {
    mocks.from.mockReturnValue(query({ config: {}, enabled_features: { pos: true } }));
    await expect(invoke(parkPosCart, {restaurantId:rid,requestId:sid,label:"test",draft:{mode:"pickup",lines:[{itemId:"plat",qty:1,sel:{}}],discount:{type:"fixed",value:1,reason:"test"}}})).rejects.toThrow("remises manuelles");
    expect(mocks.from).toHaveBeenCalledTimes(1);
  });
  it("returns current session without financial reports or closures", async () => {
    mocks.from.mockImplementation((table: string) => query(table === "restaurants" ? { id: rid, enabled_features: { pos:true } } : { id:sid,opened_at:"2026-12-05T10:00:00Z" }));
    await expect(invoke(getPosState, {restaurantId:rid})).resolves.toEqual({session:{id:sid,opened_at:"2026-12-05T10:00:00Z"},live:null,history:[],canManage:false});
    expect(mocks.rpc).not.toHaveBeenCalledWith("pos_session_report", expect.anything());
  });
  it("restricts ticket reads to the employee and open session", async () => {
    const tickets = query([]);
    mocks.from.mockImplementation((table: string) => table === "orders" ? tickets : query(table === "restaurants" ? {id:rid,enabled_features:{pos:true}} : {id:sid}));
    await invoke(getPosReceipts, {restaurantId:rid,sessionId:sid,page:0});
    expect(tickets["eq"]).toHaveBeenCalledWith("pos_created_by", "cashier-user");
    await expect(invoke(getPosReceipts, {restaurantId:rid,sessionId:rid,page:0})).rejects.toThrow("session ouverte");
  });
  it("denies another restaurant or failed role verification", async () => {
    mocks.rpc.mockResolvedValue({data:false,error:null});
    await expect(invoke(getPosState, {restaurantId:rid})).rejects.toThrow("non autorisé");
    mocks.rpc.mockResolvedValue({data:true,error:{message:"failure"}});
    await expect(invoke(getPosState, {restaurantId:rid})).rejects.toThrow("impossible");
    expect(mocks.from).not.toHaveBeenCalled();
  });
});