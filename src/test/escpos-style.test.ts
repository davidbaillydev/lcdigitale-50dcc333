import { describe, expect, it } from "vitest";
import { ticketEscpos } from "@/lib/escpos";
import { printingDefaults, printingFields, type TicketOrder } from "@/lib/ticket";

const order: TicketOrder = {
  order_number: 123, mode: "pickup", slot: "2026-11-20T12:00:00Z", total: 15,
  payment_method: "counter", notes: "Sans sauce",
  items: [{ name: "Poulet", qty: 1, details: ["Sauce: Ketchup"], selected_options: [{ name: "Cheddar", price: 1 }] }],
};
const has = (bytes: Uint8Array, command: number[]) => Buffer.from(bytes).includes(Buffer.from(command));
// Decode commands while retaining the actual hardware state for each printed line.
function lines(bytes: Uint8Array) {
  let size = 0, font = 0, spacing = 30, text = "";
  const out: { text: string; size: number; font: number; spacing: number }[] = [];
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i], op = bytes[i + 1];
    if (b === 0x1b || b === 0x1d) {
      if (b === 0x1d && op === 0x21) size = bytes[i + 2] ?? 0;
      if (b === 0x1b && op === 0x4d) font = bytes[i + 2] ?? 0;
      if (b === 0x1b && op === 0x33) spacing = bytes[i + 2] ?? 30;
      if (b === 0x1b && op === 0x32) spacing = 30;
      i += op === 0x40 || op === 0x32 ? 1 : 2;
    } else if (b === 10) { out.push({ text, size, font, spacing }); text = ""; }
    else if (b !== undefined) text += String.fromCharCode(b);
  }
  return out;
}
describe("ESC/POS hardware style", () => {
  for (const font of ["sans", "mono", "condensed"] as const) {
    it(`selects hardware font ${font === "condensed" ? "B" : "A"} for ${font}`, () => {
      const b = ticketEscpos(order, "kitchen", 80, { name: "Test" }, { font });
      expect(has(b, [0x1b, 0x4d, font === "condensed" ? 1 : 0])).toBe(true);
    });
  }
  it("compact forces font B with airy 26-dot line spacing even with standard selected", () => {
    const b = ticketEscpos(order, "kitchen", 58, { name: "Test" }, { font: "sans", textSize: "compact" });
    expect(has(b, [0x1b, 0x4d, 1])).toBe(true);
    expect(has(b, [0x1b, 0x33, 26])).toBe(true);
  });
  for (const width of [58, 80] as const) {
    it(`prints key info bands (mode, timing, payment) in double height at ${width}mm`, () => {
      const b = ticketEscpos(order, "kitchen", width, { name: "Test" }, printingFields(printingDefaults({})));
      const printed = lines(b);
      for (const token of ["EMPORTER", "Paiement au comptoir", "vu pour"]) {
        const line = printed.find((l) => l.text.includes(token));
        expect(line, token).toBeDefined();
        expect(line?.size, token).toBe(0x01); // double hauteur, largeur normale
        expect(line?.text.length, token).toBeLessThanOrEqual(width === 80 ? 48 : 32);
      }
    });
    it(`normal doubles item titles only, choices stay single height, at ${width}mm`, () => {
      const printed = lines(ticketEscpos(order, "kitchen", width, { name: "Test" }, printingFields(printingDefaults({}))));
      expect(printed.find((l) => l.text.includes("Poulet"))?.size).toBe(0x01);
      expect(printed.find((l) => l.text.includes("Ketchup"))?.size).toBe(0x00);
    });
    it(`xlarge prints items double width and height, choices, customer and totals double height, no cut word, at ${width}mm`, () => {
      const cols = width === 80 ? 48 : 32;
      const o = { ...order, first_name: "Alexia", phone: "0600000000", items: [{ name: "Christmas Burger Signature", qty: 2, total: 17, details: ["Fromage: Raclette"] }] };
      const printed = lines(ticketEscpos(o, "receipt", width, { name: "Test" }, printingFields(printingDefaults({ textSize: "xlarge" }))));
      const wide = printed.filter((l) => l.size === 0x11);
      expect(wide.map((l) => l.text.trim()).join(" ").replace(/\s+/g, " ")).toContain("2x Christmas Burger Signature");
      for (const l of printed.filter((x) => x.size === 0x11)) expect(l.text.length).toBeLessThanOrEqual(cols / 2);
      for (const token of ["Raclette", "Alexia", "Sous total"]) expect(printed.find((l) => l.text.includes(token))?.size, token).toBe(0x01);
      for (const l of printed.filter((x) => x.size === 0x01)) expect(l.text.length).toBeLessThanOrEqual(cols);
      expect(printed.find((l) => l.text.includes("Taux"))?.size).toBe(0x00);
    });
    it(`large doubles items, choices and notes, without overflow, at ${width}mm`, () => {
      const b = ticketEscpos(order, "kitchen", width, { name: "Test" }, printingFields(printingDefaults({ textSize: "large" })));
      const printed = lines(b);
      for (const token of ["Poulet", "Ketchup", "Cheddar", "Sans sauce"]) {
        const line = printed.find((l) => l.text.includes(token));
        expect(line, token).toBeDefined();
        expect(line?.size, token).toBe(0x01);
      }
      for (const line of printed.filter((l) => l.size === 0x01)) expect(line.text.length).toBeLessThanOrEqual(width === 80 ? 48 : 32);
      for (const line of printed.filter((l) => (l.size & 1) === 1)) expect(line.spacing).toBe(60);
      expect(printed.find((l) => l.text.includes("Articles:"))?.spacing).toBe(36);
      expect(has(b, [0x1b, 0x33, 36])).toBe(true);
    });
  }
});