import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

/** Passage planifié de l'agent « Factures automatiques » : ne fait rien tant que l'agence ne l'a pas allumé. */
export const Route = createFileRoute("/api/public/jobs/invoice-agent")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runInvoiceAgent } = await import("@/lib/invoice-agent.server");
        const report = await runInvoiceAgent(supabaseAdmin);
        if (report.error) console.error("invoice-agent", report.error);
        return Response.json({ skipped: report.skipped ?? null, seen: report.seen, replied: report.replied, pending: report.pending });
      },
    },
  },
});
