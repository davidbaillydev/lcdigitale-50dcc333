import { describe, expect, it } from "vitest";
import { ticketHtml } from "@/lib/ticket";
import { ticketEscpos } from "@/lib/escpos";
import type { TicketOrder } from "@/lib/ticket";

const order: TicketOrder = {
  order_number: 12, mode: "pickup", slot: "2026-12-05T12:00:00Z", total: 10, payment_method: "cash", source: "pos",
  payment_status: "paid", pos_receipt_number: 7, items: [{ name: "Kebab", qty: 1, details: [] }],
} as TicketOrder;
const text = (b: Uint8Array) => Buffer.from(b).toString("latin1");

describe("POS duplicata marking", () => {
  it("prints DUPLICATA on a reprinted receipt", () => {
    expect(ticketHtml({ ...order, duplicate: true }, "receipt", 80, "Shop")).toContain("DUPLICATA");
    expect(text(ticketEscpos({ ...order, duplicate: true }, "receipt", 80, { name: "Shop" }))).toContain("DUPLICATA");
  });
  it("never marks an original receipt as duplicata", () => {
    expect(ticketHtml(order, "receipt", 80, "Shop")).not.toContain("DUPLICATA");
    expect(text(ticketEscpos(order, "receipt", 80, { name: "Shop" }))).not.toContain("DUPLICATA");
  });
});
