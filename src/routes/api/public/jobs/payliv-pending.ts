import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

// Mobile Money : relit chez PayLiv, avec la clé de chaque restaurant, les paiements encore en attente
// (client reparti avant la confirmation, aucune notification reçue).
export const Route = createFileRoute("/api/public/jobs/payliv-pending")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { sweepPaylivPending } = await import("@/lib/payments/payliv-checkout");
        return Response.json({ settled: await sweepPaylivPending() });
      },
    },
  },
});
