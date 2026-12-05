import { createFileRoute } from "@tanstack/react-router";
import { authenticateCronRequest } from "@/integrations/supabase/cron-auth";

export const Route = createFileRoute("/api/public/jobs/pos-archives")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request);
        if (authFailure) return authFailure;
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { runPeriodicArchives } = await import("@/lib/pos-archive.server");
        const result = await runPeriodicArchives(supabaseAdmin);
        if (result.failures.length) console.error("pos-archives failures", result.failures);
        const { syncVault } = await import("@/lib/pos-vault.server");
        const vault = await syncVault(supabaseAdmin);
        if (vault.failures.length) console.error("pos-vault failures", vault.failures);
        return Response.json({ created: result.created, failed: result.failures.length, vaulted: vault.copied, vaultFailed: vault.failures.length });
      },
    },
  },
});
