// Règles pures de la configuration PayLiv (Mobile Money) : formats des clés et lecture du test de connexion.
import { z } from "zod";

export const PAYLIV_API = "https://rbaynyeeibgapxevradz.supabase.co/functions/v1";

export const paylivCredentialsSchema = z.object({
  apiKeyTest: z.string().trim().regex(/^sk_test_[A-Za-z0-9_-]{8,}$/, "La clé de test PayLiv commence par sk_test_.").optional(),
  apiKeyLive: z.string().trim().regex(/^sk_live_[A-Za-z0-9_-]{8,}$/, "La clé de production PayLiv commence par sk_live_.").optional(),
  webhookSecret: z.string().trim().regex(/^whsec_[A-Za-z0-9_-]{8,}$/, "Le secret de confirmation PayLiv commence par whsec_.").optional(),
  mode: z.enum(["test", "live"]),
});

/** Clé du mode choisi uniquement : jamais de repli sur l'autre mode. */
export function paylivKeyFor(credentials: Record<string, string> | null | undefined): { mode: "test" | "live"; key: string | null } {
  const mode = credentials?.["mode"] === "live" ? "live" : "test";
  return { mode, key: credentials?.[mode === "live" ? "apiKeyLive" : "apiKeyTest"] || null };
}

export type PaylivTestVerdict = "accepted" | "rejected" | "forbidden" | "unknown";

/**
 * Lecture de la réponse à une consultation de statut d'un paiement inexistant (aucun paiement créé).
 * Seule une réponse du service après contrôle de la clé vaut acceptation.
 */
export function paylivTestVerdict(status: number, body: unknown): PaylivTestVerdict {
  const b = body && typeof body === "object" ? (body as { code?: unknown; message?: unknown }) : {};
  if (status === 401) return "rejected";
  if (status === 403) return "forbidden";
  if (status === 200) return "accepted";
  // 404 du service = clé acceptée, paiement inconnu ; 404 de la plateforme = service introuvable.
  if (status === 404) return b.message === "Requested function was not found" || b.code === "INVALID_KEY" || b.code === "MISSING_API_KEY" ? "unknown" : "accepted";
  return "unknown";
}
