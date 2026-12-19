import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { assertManager, getRow } from "./shared";
import { PAYLIV_API, paylivKeyFor, paylivTestVerdict } from "./payliv-config";

/** Vérifie la clé PayLiv du mode choisi par une simple lecture : aucun paiement n'est créé. */
export const testPayliv = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ restaurantId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    await assertManager(context.supabase, context.userId, data.restaurantId);
    const row = await getRow(data.restaurantId, "payliv");
    const { mode, key } = paylivKeyFor(row?.credentials);
    const label = mode === "live" ? "Production" : "Test";
    if (!key) return { ok: false, msg: `Enregistrez d'abord la clé PayLiv du mode ${label}.` };
    const hook = row?.credentials?.["webhookSecret"]
      ? "Chaque paiement est vérifié auprès de PayLiv avec cette clé ; les notifications devront en plus porter la signature du secret enregistré."
      : "Chaque paiement est vérifié auprès de PayLiv avec cette clé ; aucun secret de notification n'est nécessaire.";
    try {
      // Paiement volontairement inexistant : PayLiv contrôle la clé puis répond « introuvable ».
      const response = await fetch(`${PAYLIV_API}/api-payments-status?payment_id=00000000-0000-4000-8000-000000000000`, {
        headers: { "X-API-Key": key }, signal: AbortSignal.timeout(15000),
      });
      const body: unknown = await response.json().catch(() => null);
      const verdict = paylivTestVerdict(response.status, body);
      if (verdict === "accepted") return { ok: true, msg: `Connexion réussie · clé PayLiv acceptée · mode ${label}. ${hook} Aucun paiement créé ; l'activation du pays sur le compte PayLiv n'est pas vérifiée par ce test.` };
      if (verdict === "rejected") return { ok: false, msg: `PayLiv refuse cette clé (${label}) : vérifiez-la ou recréez-la dans PayLiv → Clés API. Aucun paiement créé.` };
      if (verdict === "forbidden") return { ok: false, msg: "Clé reconnue, mais sans le droit de lecture des paiements : ajoutez les droits « payments:read » et « payments:write » à la clé dans PayLiv. Aucun paiement créé." };
      return { ok: false, msg: "PayLiv n'a pas donné de réponse exploitable : la clé n'est ni confirmée ni refusée. Réessayez plus tard ; aucun paiement créé." };
    } catch {
      return { ok: false, msg: "PayLiv ne répond pas. Réessayez plus tard ; aucun paiement créé et aucune clé validée." };
    }
  });
