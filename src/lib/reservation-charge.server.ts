export type ChargeAttempt = {
  id: string; reservation_id: string; restaurant_id: string;
  state: "pending" | "processing" | "succeeded" | "failed" | "uncertain";
  idempotency_key: string; amount_minor: number; currency: string;
  stripe_customer: string; payment_method: string; provider_fingerprint: string;
  payment_intent: string | null;
};
export type PaymentIntent = {
  id: string; status: string; amount: number; currency: string;
  customer: string; payment_method: string;
  metadata: { reservation_id?: string; attempt_id?: string };
};
export type ChargeDependencies = {
  claim: (fingerprint: string) => Promise<{ created: boolean; attempt: ChargeAttempt | null; charged: number }>;
  finish: (attempt: ChargeAttempt, state: "succeeded" | "failed" | "uncertain", intent: string | null) => Promise<void>;
  stripe: (path: string, form?: Record<string, string>, key?: string) => Promise<unknown>;
  fingerprint: string;
};

function verifiedIntent(value: unknown, attempt: ChargeAttempt): PaymentIntent {
  const pi = value as Partial<PaymentIntent> | null;
  if (!pi || typeof pi.id !== "string" || !/^pi_[A-Za-z0-9]+$/.test(pi.id) ||
      typeof pi.status !== "string" || pi.amount !== attempt.amount_minor ||
      pi.currency !== attempt.currency || pi.customer !== attempt.stripe_customer ||
      pi.payment_method !== attempt.payment_method ||
      (attempt.payment_intent !== null && pi.id !== attempt.payment_intent) ||
      pi.metadata?.reservation_id !== attempt.reservation_id || pi.metadata?.attempt_id !== attempt.id) {
    throw new Error("Résultat bancaire non reconnu ; vérification nécessaire.");
  }
  return pi as PaymentIntent;
}

/** Only the atomic claim winner may create a PaymentIntent. Every subsequent call is read-only at Stripe. */
export async function runNoShowCharge(deps: ChargeDependencies): Promise<{ charged: number }> {
  const claim = await deps.claim(deps.fingerprint);
  const attempt = claim.attempt;
  if (!attempt) return { charged: claim.charged };
  if (attempt.state === "succeeded") return { charged: attempt.amount_minor / 100 };
  if (attempt.provider_fingerprint !== deps.fingerprint || attempt.currency !== "eur" ||
      !Number.isSafeInteger(attempt.amount_minor) || attempt.amount_minor <= 0 || !attempt.idempotency_key) {
    throw new Error("Configuration bancaire modifiée ou montant invalide ; vérification nécessaire.");
  }
  let pi: PaymentIntent;
  try {
    if (claim.created) {
      pi = verifiedIntent(await deps.stripe("/payment_intents", {
          amount: String(attempt.amount_minor), currency: attempt.currency,
          customer: attempt.stripe_customer, payment_method: attempt.payment_method,
          off_session: "true", confirm: "true",
          "metadata[reservation_id]": attempt.reservation_id, "metadata[attempt_id]": attempt.id,
          description: "Frais de non-présentation",
        }, attempt.idempotency_key), attempt);
    } else if (attempt.payment_intent) {
      pi = verifiedIntent(await deps.stripe(`/payment_intents/${encodeURIComponent(attempt.payment_intent)}`), attempt);
    } else {
      // A lost POST response can be recovered by metadata search, never by a second POST.
      // Search is eventually consistent: absence is NOT evidence that no debit occurred.
      const query = `metadata['attempt_id']:'${attempt.id}' AND metadata['reservation_id']:'${attempt.reservation_id}'`;
      const result = await deps.stripe(`/payment_intents/search?query=${encodeURIComponent(query)}&limit=2`) as { data?: unknown[]; has_more?: boolean } | null;
      if (!result?.data || result.data.length !== 1 || result.has_more) throw new Error("Rapprochement nécessaire");
      pi = verifiedIntent(result.data[0], attempt);
    }
  } catch (error) {
    // May be a timeout, malformed response or a Stripe failure after processing; all fail closed.
    let recovered: PaymentIntent | null = null;
    if (error && typeof error === "object" && "paymentIntent" in error) {
      try { recovered = verifiedIntent(error.paymentIntent, attempt); } catch { /* never trust an unmatched error intent */ }
    }
    if (recovered) pi = recovered;
    else {
      if (claim.created) await deps.finish(attempt, "uncertain", null);
      throw new Error("Résultat bancaire incertain ; aucun nouveau débit ne sera lancé. Vérification nécessaire.");
    }
  }
  const state = pi.status === "succeeded" ? "succeeded"
    : ["canceled", "requires_payment_method"].includes(pi.status) ? "failed" : "uncertain";
  await deps.finish(attempt, state, pi.id);
  if (state !== "succeeded") {
    throw new Error(state === "failed"
      ? "Prélèvement échoué ; tentative conservée, aucun nouveau débit automatique."
      : "Paiement en cours ou incertain ; utilisez à nouveau l’action pour vérifier, sans nouveau débit.");
  }
  return { charged: attempt.amount_minor / 100 };
}

export async function stripeCredentialFingerprint(secret: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}