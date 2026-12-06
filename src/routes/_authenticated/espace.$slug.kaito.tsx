import { createFileRoute, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { KaitoManager } from "@/components/KaitoManager";
import { RestaurantGuard } from "@/components/RestaurantGuard";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getKaitoReport } from "@/lib/kaito-manager.functions";
import { kaitoPeriodSchema, type KaitoPeriod } from "@/lib/kaito-manager";
import { currencySchema, type Currency } from "@/lib/money";

const reportOptions = (slug: string, period: KaitoPeriod, currency?: Currency) => queryOptions({
  queryKey: ["kaito-manager", slug, period, currency ?? "default"],
  queryFn: () => getKaitoReport({ data: { slug, period, ...(currency ? { currency } : {}) } }), staleTime: 60_000,
});
export const Route = createFileRoute("/_authenticated/espace/$slug/kaito")({
  validateSearch: (search: Record<string, unknown>): { period?: KaitoPeriod; currency?: Currency } => {
    const period = kaitoPeriodSchema.safeParse(search['period']), currency = currencySchema.safeParse(search['currency']);
    return { ...(period.success ? { period: period.data } : {}), ...(currency.success ? { currency: currency.data } : {}) };
  },
  loaderDeps: ({ search }) => ({ period: search.period ?? "7", currency: search.currency }),
  loader: ({ params, deps, context }) => context.queryClient.ensureQueryData(reportOptions(params.slug, deps.period, deps.currency)),
  head: () => ({ meta: [
    { title: "KAITO Manager — Activité du restaurant · LC Digitale" },
    { name: "description", content: "Bilan consultatif du restaurant : commandes, règlements enregistrés, produits et canaux, par période et devise." },
    { property: "og:title", content: "KAITO Manager · LC Digitale" }, { property: "og:description", content: "Une lecture de l’activité du restaurant à partir des commandes enregistrées." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  component: KaitoPage,
  pendingComponent: () => <main className="mx-auto max-w-7xl space-y-6 p-6" aria-label="Chargement du bilan"><Skeleton className="h-10 w-48" /><Skeleton className="h-24 w-full" /><Skeleton className="h-64 w-full" /></main>,
  errorComponent: KaitoError,
  notFoundComponent: () => <main className="p-8"><h1 className="text-3xl">Restaurant introuvable</h1></main>,
});
function KaitoPage() {
  const { slug } = Route.useParams(), { period = "7", currency } = Route.useSearch();
  const navigate = Route.useNavigate(), router = useRouter();
  const { data: report } = useSuspenseQuery(reportOptions(slug, period, currency));
  return <RestaurantGuard level="manager"><KaitoManager key={`${slug}-${period}-${report.currency}`} report={report} period={period}
    onPeriod={(value) => { void navigate({ search: (old) => ({ ...old, period: value }) }); }}
    onCurrency={(value) => { void navigate({ search: (old) => ({ ...old, currency: value }) }); }}
    onRefresh={() => { void router.options.context.queryClient.invalidateQueries({ queryKey: ["kaito-manager", slug] }); }} /></RestaurantGuard>;
}
function KaitoError({ error }: ErrorComponentProps) {
  const router = useRouter();
  return <main className="mx-auto max-w-xl p-8"><h1 className="text-3xl">Bilan indisponible</h1><p role="alert" className="my-4 text-muted-foreground">{error instanceof Error ? error.message : "Le bilan n’a pas pu être chargé."}</p><Button onClick={() => { void router.invalidate(); }}>Réessayer</Button></main>;
}