import { createFileRoute, notFound } from "@tanstack/react-router";
import { appKeySchema } from "@/lib/apps-catalog";
import { AppLegalPage, appLegalHead } from "@/components/AppLegalPage";

export const Route = createFileRoute("/applications/$app/conditions")({
  loader: ({ params }) => {
    const parsed = appKeySchema.safeParse(params.app);
    if (!parsed.success) throw notFound();
    return { app: parsed.data };
  },
  head: appLegalHead("conditions"),
  component: Conditions,
});

function Conditions() {
  const { app } = Route.useLoaderData();
  return <AppLegalPage app={app} doc="conditions" />;
}
