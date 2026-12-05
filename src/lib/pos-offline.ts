/** Counter POS offline mode: tablet-local cache and provisional sales outbox (client-only, pure helpers + localStorage). */
export type OfflineLine = { itemId: string; sel: Record<string, string[]>; qty: number };
export type OfflinePayment = { method: "cash" | "card" | "meal_voucher"; amount: number; given?: number };
export type OfflineSale = {
  requestId: string; provisional: string; soldAt: string; sessionId: string; mode: "pickup" | "dine_in";
  lines: OfflineLine[]; payments: OfflinePayment[]; total: number;
  status: "pending" | "rejected"; error?: string; attempts: number;
};
const key = (kind: string, restaurantId: string) => `lc-pos-offline:${kind}:${restaurantId}`;
const ls = (): Storage | null => (typeof window === "undefined" ? null : window.localStorage);
function read<T>(k: string, fallback: T): T { try { const v = ls()?.getItem(k); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; } }
function write(k: string, v: unknown) { try { ls()?.setItem(k, JSON.stringify(v)); } catch { /* storage full: keep in memory */ } }

export const saveCache = (restaurantId: string, kind: "restaurant" | "options" | "state", value: unknown) => write(key(kind, restaurantId), { at: new Date().toISOString(), value });
export function loadCache<T>(restaurantId: string, kind: "restaurant" | "options" | "state"): { at: string; value: T } | null { return read(key(kind, restaurantId), null); }
/** The restaurant id is resolved from the slug when offline. */
export const saveSlugIndex = (slug: string, restaurantId: string) => write(`lc-pos-offline:slug:${slug}`, restaurantId);
export const restaurantIdForSlug = (slug: string): string | null => read(`lc-pos-offline:slug:${slug}`, null);

export const loadOutbox = (restaurantId: string): OfflineSale[] => read(key("outbox", restaurantId), []);
export const saveOutbox = (restaurantId: string, sales: OfflineSale[]) => write(key("outbox", restaurantId), sales);

/** Offline sales accept cash, meal vouchers and a standalone card terminal only; no discount or loyalty (server-checked again). */
export function offlineBlocker(input: { hasDiscount: boolean; hasLoyalty: boolean; sessionId: string | null | undefined }): string | null {
  if (!input.sessionId) return "Caisse fermée : l’ouverture nécessite une connexion.";
  if (input.hasDiscount) return "Remise indisponible hors ligne.";
  if (input.hasLoyalty) return "Fidélité indisponible hors ligne.";
  return null;
}
/** Provisional numbers HL-1, HL-2… continue per tablet and restaurant, never reused. */
export function nextProvisional(restaurantId: string): string {
  const k = key("counter", restaurantId); const n = read<number>(k, 0) + 1; write(k, n); return `HL-${n}`;
}
export function enqueueSale(restaurantId: string, sale: Omit<OfflineSale, "status" | "attempts">): OfflineSale[] {
  const list = loadOutbox(restaurantId);
  if (list.some((s) => s.requestId === sale.requestId)) return list;
  const next = [...list, { ...sale, status: "pending" as const, attempts: 0 }];
  saveOutbox(restaurantId, next); return next;
}
/** A network failure (no response) means "keep and retry"; any server answer is final. */
export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const m = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  return /Failed to fetch|NetworkError|Load failed|network|fetch failed|ERR_INTERNET|TypeError/i.test(m);
}
type Sync = (sale: OfflineSale) => Promise<unknown>;
/** Send pending sales in order. Stops at the first network failure so order is preserved; server rejections are kept for the manager. */
export async function flushOutbox(sales: OfflineSale[], sync: Sync): Promise<{ remaining: OfflineSale[]; synced: number }> {
  const remaining: OfflineSale[] = []; let synced = 0; let offline = false;
  for (const s of sales) {
    if (offline || s.status === "rejected") { remaining.push(s); continue; }
    try { await sync(s); synced++; }
    catch (e) {
      if (isNetworkError(e)) { offline = true; remaining.push({ ...s, attempts: s.attempts + 1 }); }
      else remaining.push({ ...s, status: "rejected", attempts: s.attempts + 1, error: e instanceof Error ? e.message : "Refusée" });
    }
  }
  return { remaining, synced };
}
export const retrySale = (sales: OfflineSale[], requestId: string): OfflineSale[] => sales.map((s) => { if (s.requestId !== requestId) return s; const { error: _e, ...rest } = s; return { ...rest, status: "pending" as const }; });

/** Local F-n numbering for training tickets: distinct from fiscal numbers and HL-n provisional tickets. */
export function nextTrainingNumber(restaurantId: string, store: Pick<Storage, "getItem" | "setItem"> = localStorage): string {
  const key = `pos-training-seq:${restaurantId}`; const n = (Number(store.getItem(key)) || 0) + 1; store.setItem(key, String(n)); return `F-${n}`;
}
export function trainingTicketLines(name: string, ref: string, at: string, lines: string[], totalLine: string, payLines: string[]): string[] {
  return [name, "*** MODE FORMATION ***", `TICKET ${ref}`, new Date(at).toLocaleString("fr-FR", { timeZone: "Europe/Paris" }), "--------------------------------", ...lines, "--------------------------------", totalLine, ...payLines, "", "NE VAUT PAS TICKET DE CAISSE", "Aucune vente enregistrée"];
}
