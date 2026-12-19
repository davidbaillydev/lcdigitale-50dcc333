// Règles pures du paiement Mobile Money PayLiv : opérateurs par pays, numéro, lecture des réponses.
import type { Currency, zCountry } from "../money";

export type PaylivOperator = { id: string; name: string };
export type PaylivCountry = { prefix: string; currency: Currency; operators: PaylivOperator[]; trunk0?: true };

const op = (id: string, name: string): PaylivOperator => ({ id, name });
const ORANGE = op("orange", "Orange Money"), MTN = op("mtn", "MTN MoMo"), MOOV = op("moov", "Moov Money"), WAVE = op("wave", "Wave"), AIRTEL = op("airtel", "Airtel Money");

/** Opérateurs ouverts à l'encaissement par pays, d'après la documentation PayLiv (Tchad : carte uniquement, donc absent). */
export const PAYLIV_COUNTRIES: Partial<Record<zCountry, PaylivCountry>> = {
  CI: { prefix: "225", currency: "XOF", operators: [ORANGE, MTN, MOOV, WAVE] },
  SN: { prefix: "221", currency: "XOF", operators: [ORANGE, WAVE, op("free", "Free Money")] },
  BJ: { prefix: "229", currency: "XOF", operators: [MTN, MOOV] },
  BF: { prefix: "226", currency: "XOF", operators: [ORANGE, MOOV] },
  TG: { prefix: "228", currency: "XOF", operators: [op("tmoney", "T-Money"), op("flooz", "Flooz (Moov)")] },
  ML: { prefix: "223", currency: "XOF", operators: [ORANGE, MOOV, WAVE] },
  NE: { prefix: "227", currency: "XOF", operators: [op("amanata", "Amanata"), op("mynita", "MyNita")] },
  CM: { prefix: "237", currency: "XAF", operators: [MTN, ORANGE] },
  GA: { prefix: "241", currency: "XAF", operators: [AIRTEL, MOOV], trunk0: true },
  CG: { prefix: "242", currency: "XAF", operators: [MTN, AIRTEL] },
  CF: { prefix: "236", currency: "XAF", operators: [ORANGE, MOOV] },
  GQ: { prefix: "240", currency: "XAF", operators: [MTN] },
  CD: { prefix: "243", currency: "CDF", operators: [op("mpesa", "M-Pesa"), AIRTEL, ORANGE], trunk0: true },
};

/** Mobile Money proposable : pays couvert et devise du restaurant identique à celle du pays. */
export function paylivCountry(country: zCountry, currency: Currency): PaylivCountry | null {
  const c = PAYLIV_COUNTRIES[country];
  return c && c.currency === currency ? c : null;
}

/** Numéro au format international du pays (+indicatif), ou null s'il n'est pas plausible. */
export function normalizePaylivPhone(country: Pick<PaylivCountry, "prefix" | "trunk0">, raw: string): string | null {
  const { prefix } = country;
  let d = raw.replace(/[^\d+]/g, "");
  let international = false;
  if (d.startsWith("+")) { d = d.slice(1); international = true; }
  else if (d.startsWith("00")) { d = d.slice(2); international = true; }
  d = d.replace(/\D/g, "");
  if (!international && d.startsWith(prefix) && d.length > 10) international = true;
  if (international && !d.startsWith(prefix)) return null;
  let national = international ? d.slice(prefix.length) : d;
  // Gabon et RD Congo : le zéro initial du numéro national disparaît à l'international.
  if (country.trunk0) national = national.replace(/^0/, "");
  return national.length >= 7 && national.length <= 10 ? `+${prefix}${national}` : null;
}

export type PaylivStep = { kind: "push" | "otp" | "redirect"; instructions: string | null; url: string | null; expiresAt: string | null };
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 400) : null);
const safeUrl = (v: unknown) => { const s = str(v); try { return s && new URL(s).protocol === "https:" ? s : null; } catch { return null; } };

/** Lecture de la réponse de création : identifiant du paiement et suite attendue du client. */
export function paylivStep(body: unknown, now = Date.now()): { paymentId: string; step: PaylivStep } | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const paymentId = str(b["payment_id"]) ?? str(b["id"]);
  if (b["success"] === false || !paymentId || !/^[0-9a-f-]{36}$/i.test(paymentId)) return null;
  const next = b["next_action"];
  const nextName = typeof next === "string" ? next : null;
  const url = safeUrl(b["next_action_url"]) ?? (next && typeof next === "object" ? safeUrl((next as Record<string, unknown>)["redirect_url"]) : null);
  const otp = b["requires_otp"] === true || nextName === "submit_otp" || b["status"] === "awaiting_otp";
  const kind = otp ? "otp" : url && (nextName === "redirect" || !nextName) ? "redirect" : "push";
  const seconds = typeof b["expires_in"] === "number" && b["expires_in"] > 0 ? b["expires_in"] : null;
  const expiresAt = str(b["confirmation_expires_at"]) ?? str(b["otp_expires_at"]) ?? (seconds ? new Date(now + seconds * 1000).toISOString() : null);
  return { paymentId, step: { kind, instructions: (otp ? str(b["otp_instructions"]) : null) ?? str(b["confirmation_instructions"]) ?? str(b["instructions"]), url: kind === "redirect" ? url : null, expiresAt } };
}

const FAILED = ["failed", "expired", "cancelled", "canceled", "rejected"];
/**
 * Lecture du statut relu chez PayLiv. « Payé » exige l'identifiant attendu, is_paid, le montant exact et la devise de la commande :
 * un paiement d'un autre montant n'envoie jamais la commande en cuisine.
 */
export function paylivOutcome(body: unknown, expected: { paymentId: string; total: number; currency: string }): "paid" | "failed" | "pending" | "mismatch" {
  if (!body || typeof body !== "object") return "pending";
  const b = body as Record<string, unknown>;
  if (str(b["id"]) !== expected.paymentId) return "pending";
  const status = String(b["status"] ?? "").toLowerCase();
  if (b["is_paid"] === true && (status === "paid" || status === "completed")) {
    return Number(b["amount"]) === Number(expected.total) && String(b["currency"] ?? "").toUpperCase() === expected.currency ? "paid" : "mismatch";
  }
  return FAILED.includes(status) ? "failed" : "pending";
}

/** Messages clients pour un refus de création, sans détail technique. */
export function paylivCreateError(status: number, code: unknown): { message: string; definite: boolean } {
  if (status === 400 || status === 422) return { definite: true, message: code === "AMOUNT_TOO_LOW" ? "Montant trop faible pour un paiement Mobile Money." : "Numéro ou opérateur Mobile Money refusé. Vérifiez le numéro et l'opérateur choisi." };
  if (status === 401 || status === 403 || status === 402) return { definite: true, message: "Le paiement Mobile Money est momentanément indisponible pour ce restaurant." };
  if (status === 409 || status === 429) return { definite: true, message: "Une demande de paiement vient déjà d'être envoyée. Patientez un instant avant de réessayer." };
  return { definite: false, message: "L'opérateur Mobile Money n'a pas répondu. Si une demande de paiement arrive malgré tout sur votre téléphone, ne la validez pas, puis réessayez dans quelques minutes." };
}

/**
 * Confiance accordée à une notification PayLiv. Avec un secret enregistré, la signature est exigée ;
 * sans secret, la notification n'est qu'un signal : rien n'est cru de son contenu, le statut est relu chez PayLiv.
 */
export function paylivWebhookTrust(secret: string | null | undefined, signatureValid: boolean): "signed" | "ping" | "refused" {
  if (!secret) return "ping";
  return signatureValid ? "signed" : "refused";
}

/** Commande déclarée par PayLiv lui-même dans le statut relu avec la clé du restaurant (jamais lue dans la notification). */
export function paylivStatusOrderId(body: unknown, paymentId: string): string | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (b["id"] !== paymentId) return null;
  const m = b["metadata"];
  const id = m && typeof m === "object" ? (m as Record<string, unknown>)["order_id"] : null;
  return typeof id === "string" && id ? id : null;
}
