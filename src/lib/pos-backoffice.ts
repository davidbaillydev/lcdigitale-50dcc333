/** Pure helpers for the counter POS back office (client-safe). */
export const POS_BACKOFFICE_SECTIONS = [
  { id: "ventes", label: "Ventes" },
  { id: "impressions", label: "Impressions" },
  { id: "z", label: "Z de caisse" },
  { id: "totaux", label: "Grands totaux" },
  { id: "jet", label: "JET" },
  { id: "logs", label: "Logs" },
  { id: "archives", label: "Archives fiscales" },
  { id: "integrite", label: "Intégrité" },
  { id: "documentation", label: "Documentation" },
] as const;
export type PosBackofficeSection = (typeof POS_BACKOFFICE_SECTIONS)[number]["id"];

export const POS_PRINT_EVENTS = ["print_receipt", "reprint_receipt", "print_report"] as const;
export type PosPrintEvent = (typeof POS_PRINT_EVENTS)[number];

export const POS_EVENT_LABELS: Record<string, string> = {
  sale: "Vente", discount: "Remise", void: "Annulation", cash_in: "Entrée d’espèces", cash_out: "Sortie d’espèces",
  open_session: "Ouverture de caisse", close_z: "Clôture Z", configuration_change: "Modification de configuration",
  archive_created: "Archive fiscale", integrity_error: "Anomalie d’intégrité",
  offline_sale_synced: "Vente hors ligne synchronisée", print_receipt: "Impression ticket", reprint_receipt: "Duplicata ticket", print_report: "Impression rapport",
};
export const posEventLabel = (t: string) => POS_EVENT_LABELS[t] ?? t;
/** Technical log = every JET event except plain sales and their discounts. */
export const isLogEvent = (t: string) => t !== "sale" && t !== "discount";

export type GrandTotalRow = { created_at: string; total: number; status: string };
export type GrandTotals = { perpetual: number; perpetualCount: number; cancelled: number; day: number; month: number; year: number };
const parisKey = (d: Date) => new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const round = (n: number) => Math.round(n * 100) / 100;
/** Cumulative totals: cancelled sales stay recorded but are excluded from the totals. Periods use Paris dates. */
export function posGrandTotals(rows: GrandTotalRow[], now = new Date()): GrandTotals {
  const today = parisKey(now);
  const t = { perpetual: 0, perpetualCount: 0, cancelled: 0, day: 0, month: 0, year: 0 };
  for (const r of rows) {
    const amount = Number(r.total) || 0;
    if (r.status === "cancelled") { t.cancelled += amount; continue; }
    const k = parisKey(new Date(r.created_at));
    t.perpetual += amount; t.perpetualCount++;
    if (k === today) t.day += amount;
    if (k.slice(0, 7) === today.slice(0, 7)) t.month += amount;
    if (k.slice(0, 4) === today.slice(0, 4)) t.year += amount;
  }
  return { perpetual: round(t.perpetual), perpetualCount: t.perpetualCount, cancelled: round(t.cancelled), day: round(t.day), month: round(t.month), year: round(t.year) };
}
