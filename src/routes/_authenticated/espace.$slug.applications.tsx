import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Download, QrCode, Smartphone } from "lucide-react";
import { RestaurantGuard, RestaurantNav } from "@/components/RestaurantGuard";
import { Crumbs } from "@/components/Crumbs";
import { AppIcon } from "@/components/AppIcon";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/lib/theme";
import { appMeta, formatSize } from "@/lib/apps-catalog";
import { getRestaurantApps } from "@/lib/apps.functions";

const appsOptions = (slug: string) => queryOptions({ queryKey: ["restaurant-apps", slug], queryFn: () => getRestaurantApps({ data: { slug } }), staleTime: 10 * 60 * 1000 });

export const Route = createFileRoute("/_authenticated/espace/$slug/applications")({
  head: () => ({ meta: [
    { title: "Applications à installer — LC Digitale" },
    { name: "description", content: "Installez LC Caisse, LC Cuisine, LC Borne et les autres apps sur vos tablettes Android." },
    { property: "og:title", content: "Applications — LC Digitale" },
    { property: "og:description", content: "Les applications de votre restaurant, prêtes à installer sur tablette." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(appsOptions(params.slug)),
  errorComponent: ({ error }) => <main className="p-6" role="alert">Impossible de charger les applications : {error instanceof Error ? error.message : "réessayez."}</main>,
  notFoundComponent: () => <main className="p-6">Restaurant introuvable.</main>,
  component: Page,
});

function QrOf({ url }: { url: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => { void QRCode.toDataURL(url, { width: 360, margin: 1, errorCorrectionLevel: "M" }).then(setSrc); }, [url]);
  return src ? <img src={src} alt="QR code de téléchargement" className="mx-auto size-44 rounded-lg bg-white p-2" /> : <div className="mx-auto size-44 animate-pulse rounded-lg bg-muted" />;
}

function Page() {
  const { slug } = Route.useParams();
  const { data } = useSuspenseQuery(appsOptions(slug));
  const [qr, setQr] = useState<string | null>(null);
  return (
    <RestaurantGuard level="manager">
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <div className="flex items-center justify-between gap-3"><Crumbs slug={slug} page="Applications" /><ThemeToggle /></div>
        <RestaurantNav slug={slug} />
        <header className="space-y-2">
          <h1 className="font-display text-3xl font-semibold">Applications</h1>
          <p className="max-w-2xl text-muted-foreground">Installez vos apps sur les tablettes Android du restaurant. Ouvrez cette page sur la tablette et appuyez sur « Installer », ou scannez le QR code.</p>
        </header>
        {data.apps.length === 0 ? (
          <section className="rounded-2xl border border-dashed border-border p-8 text-center">
            <Smartphone className="mx-auto mb-3 size-8 text-muted-foreground" />
            <h2 className="font-display text-xl font-semibold">Aucune application activée</h2>
            <p className="mt-1 text-muted-foreground">Votre agence active les applications incluses dans votre abonnement.</p>
          </section>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {data.apps.map(({ appKey, release }) => {
              const m = appMeta(appKey);
              return (
                <li key={appKey} className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
                  <div className="flex items-start gap-4">
                    <AppIcon app={appKey} />
                    <div className="min-w-0">
                      <h2 className="font-display text-xl font-semibold">{m.name}</h2>
                      <p className="text-sm text-muted-foreground">{m.audience}{release ? ` · v${release.version} · ${formatSize(release.sizeBytes)}` : ""}</p>
                    </div>
                  </div>
                  <p className="text-sm">{m.tagline}</p>
                  {release?.notes && <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground"><span className="font-medium text-foreground">Nouveautés : </span>{release.notes}</p>}
                  {release?.url ? (
                    <div className="mt-auto grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                      <Button asChild className="min-h-12"><a href={release.url}><Download />Installer sur cette tablette</a></Button>
                      <Button variant="outline" className="min-h-12" onClick={() => setQr(qr === appKey ? null : appKey)} aria-label={`QR code ${m.name}`}><QrCode /></Button>
                      {qr === appKey && <div className="col-span-2 pt-2"><QrOf url={release.url} /><p className="mt-2 text-center text-xs text-muted-foreground">Lien valable 1 heure.</p></div>}
                    </div>
                  ) : <p className="mt-auto text-sm text-muted-foreground">Version bientôt disponible.</p>}
                </li>
              );
            })}
          </ul>
        )}
        {data.apps.length > 0 && <p className="text-sm text-muted-foreground">À la première installation, Android demande d'autoriser l'installation depuis le navigateur : acceptez une fois, c'est normal hors Play Store.</p>}
      </main>
    </RestaurantGuard>
  );
}
