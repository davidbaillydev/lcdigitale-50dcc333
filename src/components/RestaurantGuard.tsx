import { MoneyProvider } from "@/lib/money-context";
import { currencyOf } from "@/lib/money";
import { useEffect, type ReactNode } from "react";
import { Link, Navigate, useParams, useRouterState } from "@tanstack/react-router";
import { Loader2, ShieldAlert } from "lucide-react";
import { useStaff } from "@/hooks/use-staff";
import { allowsRestaurantLevel, managesRestaurant, usesPos, type RestaurantLevel } from "@/lib/staff-access";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { rememberLastRestaurant } from "@/lib/last-restaurant";
import { posEnabled } from "@/lib/pos-register";
import { canSeeDisplayScreens, canSeeLoyalty } from "@/lib/restaurant-sections";
import { CountryFlag } from "@/components/CountryFlag";
import { countryOf } from "@/lib/country";

type Level = RestaurantLevel;

function Denied({ message }: { message: string }) {
  return (
    <div className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <ShieldAlert className="h-12 w-12 text-destructive" aria-hidden />
      <h1 className="text-3xl">Accès non autorisé</h1>
      <p className="text-muted-foreground">{message}</p>
      <Button asChild><Link to="/espace">Mes restaurants</Link></Button>
    </div>
  );
}

const Loading = () => <div className="flex min-h-[60dvh] items-center justify-center" role="status" aria-label="Chargement"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;

/** Garde des pages restaurant : restaurant inconnu → refus ; rôle insuffisant → retour à l'écran cuisine. */
export function RestaurantGuard({ level, children }: { level: Level; children: ReactNode }) {
  const { slug } = useParams({ strict: false }) as { slug?: string };
  const { loading, user, restaurants, error, refresh } = useStaff();
  const granted = !loading && !!user && !!slug && restaurants.some((x) => x.slug === slug);
  useEffect(() => {
    if (granted && slug) rememberLastRestaurant(slug);
  }, [granted, slug]);
  if (error) return <div role="alert" className="mx-auto max-w-xl space-y-3 p-6 text-destructive"><p>Impossible de vérifier vos accès : {error}</p><Button variant="secondary" onClick={refresh}>Réessayer</Button></div>;
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/connexion" replace />;
  const r = restaurants.find((x) => x.slug === slug);
  if (!r || !slug) return <Denied message="Ce restaurant ne fait pas partie de vos établissements." />;
  if (!allowsRestaurantLevel(r.role, level)) return r.role === "cashier"
    ? <Navigate to="/espace/$slug/caisse" params={{ slug }} replace />
    : <Navigate to="/espace/$slug" params={{ slug }} replace />;
  return <MoneyProvider currency={currencyOf({ config: r.config as { currency?: string } | null })}>{children}</MoneyProvider>;
}

/** Garde des pages multi-restaurants (factures, tableau de bord) : interdites aux comptes Cuisine seuls. */
export function ManagerOnlyGuard({ children }: { children: ReactNode }) {
  const { loading, user, restaurants, error, refresh } = useStaff();
  if (error) return <div role="alert" className="mx-auto max-w-xl space-y-3 p-6 text-destructive"><p>Impossible de vérifier vos accès : {error}</p><Button variant="secondary" onClick={refresh}>Réessayer</Button></div>;
  if (loading) return <Loading />;
  if (!user) return <Navigate to="/connexion" replace />;
  if (!restaurants.some((r) => managesRestaurant(r.role))) {
    const only = restaurants.length === 1 ? restaurants[0] : undefined;
    return only ? <Navigate to={only.role === "cashier" ? "/espace/$slug/caisse" : "/espace/$slug"} params={{ slug: only.slug }} replace /> : <Navigate to="/espace" replace />;
  }
  return <>{children}</>;
}

/** Barre de navigation entre les pages du restaurant, filtrée selon le rôle et les modules. */
export function RestaurantNav({ slug, className }: { slug: string; className?: string }) {
  const { restaurants } = useStaff();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const r = restaurants.find((x) => x.slug === slug);
  if (!r) return null;
  const mgr = managesRestaurant(r.role);
  const f = r.features;
  const links: { to: string; label: string; show: boolean }[] = [
    { to: "/espace/$slug", label: "Cuisine", show: allowsRestaurantLevel(r.role, "kitchen") },
    { to: "/espace/$slug/caisse", label: "Caisse", show: usesPos(r.role) && posEnabled({ config: r.config, enabled_features: f }) },
    { to: "/espace/$slug/carte", label: "Carte", show: mgr },
    { to: "/espace/$slug/reservations", label: "Réservations", show: allowsRestaurantLevel(r.role, "kitchen") && f.reservation },
    { to: "/espace/$slug/reglages", label: "Réglages", show: mgr },
    { to: "/espace/$slug/livraison", label: "Livraison", show: mgr && f.livraison },
    { to: "/espace/$slug/qr", label: "QR codes", show: mgr && f.qrcode },
    { to: "/espace/$slug/ecrans", label: "Écrans de suivi", show: canSeeDisplayScreens(r.role, f) },
    { to: "/espace/$slug/fidelite", label: "Fidélité", show: canSeeLoyalty(r.role, f) },
    { to: "/espace/$slug/clients", label: "Clients", show: mgr },
    { to: "/espace/$slug/statistiques", label: "Statistiques", show: mgr },
    { to: "/espace/$slug/equipe", label: "Équipe", show: r.role === "agency" },
  ];
  return (
    <nav aria-label="Pages du restaurant" className={cn("flex gap-2 overflow-x-auto pb-1", className)}>
      <span className="flex shrink-0 items-center px-1"><CountryFlag country={countryOf(r)} /></span>
      {links.filter((l) => l.show).map((l) => {
        const href = l.to.replace("$slug", slug);
        const active = path.replace(/\/$/, "") === href;
        return (
          <Button key={l.to} asChild size="sm" variant={active ? "default" : "secondary"} className="min-h-11 shrink-0">
            <Link to={l.to} params={{ slug }} aria-current={active ? "page" : undefined}>{l.label}</Link>
          </Button>
        );
      })}
    </nav>
  );
}
