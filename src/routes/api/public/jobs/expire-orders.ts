import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/expire-orders")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { expireMissedOrders } = await import("@/lib/order-deadline.server");
        const expired = await expireMissedOrders(supabaseAdmin);
        // Mobile Money : relecture chez PayLiv des paiements en attente ; un échec ici ne bloque jamais l'expiration.
        const { sweepPaylivPending } = await import("@/lib/payments/payliv-checkout");
        const payliv = await sweepPaylivPending().catch(() => 0);
        return Response.json({ expired, payliv });
      },
    },
  },
});
