import { z } from "zod";

// Client-safe operational projection. Provider identifiers never belong in this DTO.
export const RESERVATION_DISPLAY_COLUMNS = "id, restaurant_id, customer_name, phone, email, party_size, starts_at, notes, status, no_show_fee, charged_amount, created_at, updated_at";
export const reservationStatusInput = z.object({
  id: z.string().uuid(), status: z.enum(["seated", "cancelled"]),
}).strict();
export type ReservationActionStatus = z.infer<typeof reservationStatusInput>["status"];
export function assertReservationTransition(current: string, next: ReservationActionStatus) {
  if (current !== "confirmed" || !["seated", "cancelled"].includes(next)) {
    throw new Error("Seule une réservation confirmée peut être modifiée.");
  }
}

export type ReservationDisplayRow = {
  id: string; restaurant_id: string; customer_name: string; phone: string; email: string | null;
  party_size: number; starts_at: string; notes: string | null; status: string;
  no_show_fee: number; charged_amount: number | null; created_at: string; updated_at: string;
};
export function reservationDisplay(row: ReservationDisplayRow, hasCard: boolean) {
  // Whitelist again at the serialization boundary, even if a query later grows.
  return {
    id: row.id, restaurant_id: row.restaurant_id, customer_name: row.customer_name,
    phone: row.phone, email: row.email, party_size: row.party_size, starts_at: row.starts_at,
    notes: row.notes, status: row.status, no_show_fee: Number(row.no_show_fee),
    charged_amount: row.charged_amount === null ? null : Number(row.charged_amount),
    created_at: row.created_at, updated_at: row.updated_at, has_card: hasCard,
  };
}