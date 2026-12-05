/** LC Display : DTO public minimal — jamais de nom, téléphone, adresse, articles ni montant. */
export type DisplayOrder = { order_number: number; status: "preparing" | "ready"; mode: string };

type Row = { order_number: number; status: string; mode: string; is_test?: boolean | null; updated_at?: string | null };

export function toDisplayBoard(rows: Row[]): DisplayOrder[] {
  const out: DisplayOrder[] = [];
  for (const r of rows) {
    if (r.is_test || r.mode === "delivery") continue;
    if (r.status === "accepted") out.push({ order_number: r.order_number, status: "preparing", mode: r.mode });
    else if (r.status === "ready") out.push({ order_number: r.order_number, status: "ready", mode: r.mode });
  }
  return out.sort((a, b) => a.order_number - b.order_number);
}
