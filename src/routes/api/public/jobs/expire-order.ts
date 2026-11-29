import { createFileRoute } from "@tanstack/react-router";

/** Échéance individuelle d'une livraison. Le jeton aléatoire est vérifié côté serveur. */
export const Route = createFileRoute("/api/public/jobs/expire-order")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { expireOrderRequest } = await import("@/lib/order-expiration-request.server");
        return expireOrderRequest(request, supabaseAdmin);
      },
    },
  },
});
