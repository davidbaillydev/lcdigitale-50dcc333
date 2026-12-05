import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, MonitorPlay, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { RestaurantGuard, RestaurantNav } from "@/components/RestaurantGuard";
import { FeatureGate } from "@/components/FeatureGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useStaff } from "@/hooks/use-staff";
import { createDisplayScreen, listDisplayScreens, revokeDisplayScreen } from "@/lib/display.functions";

export const Route = createFileRoute("/_authenticated/espace/$slug/ecrans")({
  head: () => ({ meta: [{ title: "Écrans de suivi — LC Display" }, { name: "robots", content: "noindex" }] }),
  component: () => <RestaurantGuard level="manager"><Gated /></RestaurantGuard>,
});

function Gated() {
  const { slug } = Route.useParams();
  return <FeatureGate slug={slug} feature="display"><Page /></FeatureGate>;
}

function Page() {
  const { slug } = Route.useParams();
  const { restaurants } = useStaff();
  const restaurantId = restaurants.find((r) => r.slug === slug)?.id;
  const qc = useQueryClient();
  const list = useServerFn(listDisplayScreens);
  const create = useServerFn(createDisplayScreen);
  const revoke = useServerFn(revokeDisplayScreen);
  const key = ["display-screens", restaurantId];
  const { data: screens = [] } = useQuery({ queryKey: key, queryFn: () => list({ data: { restaurantId: restaurantId! } }), enabled: !!restaurantId });
  const [name, setName] = useState("Écran comptoir");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [promo, setPromo] = useState("");
  const [link, setLink] = useState<{ url: string; qr: string } | null>(null);

  const add = useMutation({
    mutationFn: () => create({ data: { restaurantId: restaurantId!, name, theme, promoText: promo } }),
    onSuccess: async ({ token }) => {
      const url = `${window.location.origin}/${slug}/display?ecran=${token}`;
      setLink({ url, qr: await QRCode.toDataURL(url, { width: 320, margin: 1 }) });
      qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erreur"),
  });
  const del = useMutation({
    mutationFn: (id: string) => revoke({ data: { restaurantId: restaurantId!, id } }),
    onSuccess: () => { toast.success("Écran révoqué"); qc.invalidateQueries({ queryKey: key }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erreur"),
  });
  useEffect(() => setLink(null), [restaurantId]);

  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-8">
      <RestaurantNav slug={slug} />
      <div>
        <h1 className="flex items-center gap-2 text-3xl"><MonitorPlay className="h-7 w-7" /> Écrans de suivi</h1>
        <p className="mt-1 text-muted-foreground">Affichez sur une TV les numéros en préparation et prêts. Aucun nom ni montant n'est visible.</p>
      </div>

      <section className="space-y-4 rounded-xl border p-4">
        <h2 className="text-xl">Nouvel écran</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><Label htmlFor="ds-name">Nom</Label><Input id="ds-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></div>
          <div><Label htmlFor="ds-theme">Thème</Label>
            <select id="ds-theme" className="h-12 w-full rounded-md border bg-background px-3" value={theme} onChange={(e) => setTheme(e.target.value as "dark" | "light")}>
              <option value="dark">Sombre</option><option value="light">Clair</option>
            </select>
          </div>
        </div>
        <div><Label htmlFor="ds-promo">Message promo (optionnel)</Label><Input id="ds-promo" value={promo} maxLength={140} onChange={(e) => setPromo(e.target.value)} placeholder="Ex. : -10 % sur votre prochaine commande en ligne" /></div>
        <Button className="h-12" disabled={!name.trim() || add.isPending || !restaurantId} onClick={() => add.mutate()}>Créer l'écran</Button>
        {link && (
          <div className="grid gap-4 rounded-lg bg-muted p-4 sm:grid-cols-[auto_minmax(0,1fr)]">
            <img src={link.qr} alt="QR code de l'écran" className="h-40 w-40 rounded bg-white p-1" />
            <div className="min-w-0 space-y-2">
              <p className="font-medium">Ouvrez ce lien sur la TV. Il ne sera plus affiché ensuite.</p>
              <p className="break-all text-sm text-muted-foreground">{link.url}</p>
              <Button variant="outline" className="h-12" onClick={() => navigator.clipboard.writeText(link.url).then(() => toast.success("Lien copié"))}><Copy className="mr-2 h-4 w-4" />Copier le lien</Button>
            </div>
          </div>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-xl">Écrans actifs</h2>
        {screens.length === 0 && <p className="text-muted-foreground">Aucun écran.</p>}
        {screens.map((s) => (
          <div key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border p-3">
            <div className="min-w-0"><p className="truncate font-medium">{s.name}</p><p className="text-sm text-muted-foreground">Thème {s.theme === "dark" ? "sombre" : "clair"}{s.promo_text ? ` · ${s.promo_text}` : ""}</p></div>
            <Button variant="outline" className="h-12" disabled={del.isPending} onClick={() => { if (confirm(`Révoquer « ${s.name} » ? L'écran affichera « Écran indisponible ».`)) del.mutate(s.id); }}><Trash2 className="mr-2 h-4 w-4" />Révoquer</Button>
          </div>
        ))}
      </section>
    </main>
  );
}
