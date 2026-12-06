import { createFileRoute } from "@tanstack/react-router";
import { kaitoAnalysisSchema } from "@/lib/kaito-manager";

export const Route = createFileRoute("/api/kaito-manager")({ server: { handlers: { POST: async ({ request }) => {
  const parsed = kaitoAnalysisSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Demande invalide." }, { status: 400 });
  const { authenticateKaito, readKaitoReport } = await import("@/lib/kaito-manager.server");
  let context;
  try { context = await authenticateKaito(request); }
  catch { return Response.json({ error: "Connexion requise." }, { status: 401 }); }
  let report;
  try { report = await readKaitoReport(context.db, context.userId, parsed.data); }
  catch { return Response.json({ error: "Restaurant inaccessible ou accès réservé au gérant et à l’agence." }, { status: 403 }); }
  if (!report.current.orders) return Response.json({ error: "Aucune commande retenue sur cette période. Choisissez une autre période." }, { status: 422 });
  try {
    const { streamKaitoAnalysis } = await import("@/lib/kaito-analysis.server");
    return await streamKaitoAnalysis(report, parsed.data.question);
  } catch (error) {
    console.error("kaito-analysis start", error instanceof Error ? error.name : "unknown");
    return Response.json({ error: "KAITO est indisponible. Aucune relance automatique ; vérifiez les crédits et réessayez volontairement." }, { status: 502 });
  }
} } } });