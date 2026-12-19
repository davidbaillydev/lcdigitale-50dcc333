import { createFileRoute } from "@tanstack/react-router";

// Notification PayLiv (Mobile Money) : elle ne prouve jamais un paiement. Si le restaurant a un secret, la signature du corps brut
// est exigée ; sinon c'est un simple signal. Dans tous les cas le statut réel est relu chez PayLiv avec la clé du restaurant.
export const Route = createFileRoute("/api/public/payliv-webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const raw = await request.text();
        if (raw.length > 20_000) return new Response("ignored", { status: 413 });
        const signature = request.headers.get("x-webhook-signature") ?? "";
        const { handlePaylivWebhook } = await import("@/lib/payments/payliv-checkout");
        try {
          const status = await handlePaylivWebhook(raw, signature);
          return new Response(status === 200 ? "ok" : "refused", { status });
        } catch (e) {
          console.error("payliv-webhook", e instanceof Error ? e.message : "erreur");
          return new Response("error", { status: 500 });
        }
      },
    },
  },
});
