import { verifyChain, ZERO_HASH, type ChainEntry } from "./pos-integrity";
import type { LegalInfo } from "./legal";

export type PosSnapshot = {
  version: string; capturedAt: string;
  restaurant: { id: string; name: string; slug: string; address: string | null; legal: LegalInfo | null };
  head: { starts_at: string; legacy_last_number: number; receipt_number: number; receipt_hash: string; event_number: number; event_hash: string } | null;
  receipts: ChainEntry[]; jet: (ChainEntry & { id: string; event_type: string; actor_id: string | null; created_at: string })[];
  sessions: unknown[]; cashEvents: unknown[]; legacyReceipts: unknown[];
};
/** Recompute both SHA-256 chains and compare them with the stored heads. */
export async function checkPosSnapshot(snapshot: PosSnapshot): Promise<boolean> {
  const h = snapshot.head;
  if (!h) return snapshot.receipts.length === 0 && snapshot.jet.length === 0;
  const lastReceipt = snapshot.receipts.at(-1), lastEvent = snapshot.jet.at(-1);
  return await verifyChain(snapshot.receipts, h.legacy_last_number) && await verifyChain(snapshot.jet)
    && (lastReceipt?.sequence ?? h.legacy_last_number) === h.receipt_number
    && (lastReceipt?.hash ?? ZERO_HASH) === h.receipt_hash
    && (lastEvent?.sequence ?? 0) === h.event_number && (lastEvent?.hash ?? ZERO_HASH) === h.event_hash;
}
