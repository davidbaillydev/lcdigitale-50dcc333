import { describe, expect, it } from "vitest";
import { featuresOf } from "@/lib/features";
import { toDisplayBoard } from "@/lib/display-board";

describe("LC Display", () => {
  it("module payant désactivé par défaut", () => {
    expect(featuresOf({}).display).toBe(false);
    expect(featuresOf({ display: true }).display).toBe(true);
  });
  it("DTO minimal, sans test ni livraison", () => {
    const board = toDisplayBoard([
      { order_number: 3, status: "ready", mode: "pickup", customer_name: "Alice", total: 12 } as never,
      { order_number: 1, status: "accepted", mode: "dine_in" },
      { order_number: 2, status: "accepted", mode: "delivery" },
      { order_number: 4, status: "ready", mode: "pickup", is_test: true },
      { order_number: 5, status: "new", mode: "pickup" },
    ]);
    expect(board).toEqual([
      { order_number: 1, status: "preparing", mode: "dine_in" },
      { order_number: 3, status: "ready", mode: "pickup" },
    ]);
  });
});
