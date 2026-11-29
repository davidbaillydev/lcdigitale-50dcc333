import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ expire: vi.fn(), finalize: vi.fn() }));
vi.mock("@/lib/order-deadline.server", () => ({ expireMissedOrders: mocks.expire, finalizeExpiredOrder: mocks.finalize }));
import { expireOrderRequest } from "@/lib/order-expiration-request.server";

const orderId = "0e4a19af-21a2-4db2-b7cf-e542ed8e54ea";
const token = "bf64b82b-45c2-4cd7-86f4-2cf87394de25";
const request = () => new Request("https://restaurant.lcdigitale.fr/api/public/jobs/expire-order", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ orderId, token }),
});

function database(job: unknown, cleanupError: unknown = null) {
  const query = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn().mockResolvedValue({ data: job, error: null }),
    delete: vi.fn().mockReturnThis(),
  };
  query.eq.mockImplementation(() => query);
  query.delete.mockReturnValue({ eq: vi.fn().mockResolvedValue({ error: cleanupError }) });
  return { db: { from: vi.fn(() => query) } as never, query };
}

beforeEach(() => { vi.clearAllMocks(); mocks.expire.mockResolvedValue(1); mocks.finalize.mockResolvedValue(1); });

describe("appel d’expiration individuel", () => {
  it("rejette un jeton invalide sans expirer la commande", async () => {
    const { db } = database(null);
    const response = await expireOrderRequest(request(), db);
    expect(response.status).toBe(401);
    expect(mocks.expire).not.toHaveBeenCalled();
  });

  it("refuse une échéance encore en cours et conserve son jeton", async () => {
    const future = new Date(Date.now() + 60_000).toISOString();
    const { db, query } = database({ token, accept_deadline: future, orders: { mode: "delivery", status: "new", missed_at: null, accept_deadline: future } });
    const response = await expireOrderRequest(request(), db);
    expect(response.status).toBe(409);
    expect(mocks.expire).not.toHaveBeenCalled();
    expect(query.delete).not.toHaveBeenCalled();
  });

  it("expire exactement la livraison échue puis supprime le jeton", async () => {
    const past = new Date(Date.now() - 1_000).toISOString();
    const { db, query } = database({ token, accept_deadline: past, orders: { mode: "delivery", status: "new", missed_at: null, accept_deadline: past } });
    const response = await expireOrderRequest(request(), db);
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ expired: 1 });
    expect(mocks.expire).toHaveBeenCalledExactlyOnceWith(db, orderId);
    expect(query.delete).toHaveBeenCalledTimes(1);
  });

  it("finalise le remboursement après le changement d’état effectué en base", async () => {
    const past = new Date(Date.now() - 1_000).toISOString();
    const { db } = database({ token, accept_deadline: past, orders: { mode: "delivery", status: "cancelled", missed_at: past, accept_deadline: past } });
    const response = await expireOrderRequest(request(), db);
    expect(response.status).toBe(200);
    expect(mocks.finalize).toHaveBeenCalledExactlyOnceWith(db, orderId);
    expect(mocks.expire).not.toHaveBeenCalled();
  });

  it("rejette un corps mal formé sans lecture de commande", async () => {
    const { db } = database(null);
    const response = await expireOrderRequest(new Request("https://restaurant.lcdigitale.fr/api/public/jobs/expire-order", { method: "POST", body: "null" }), db);
    expect(response.status).toBe(400);
    expect(mocks.expire).not.toHaveBeenCalled();
  });
});
