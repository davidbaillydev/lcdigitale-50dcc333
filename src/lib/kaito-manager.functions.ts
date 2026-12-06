import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { kaitoInputSchema } from "./kaito-manager";

export const getKaitoReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => kaitoInputSchema.parse(input))
  .handler(async ({ data, context }) => {
    const { readKaitoReport } = await import("./kaito-manager.server");
    return readKaitoReport(context.supabase, context.userId, data);
  });