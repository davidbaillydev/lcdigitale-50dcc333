import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Gift, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { RestaurantGuard, RestaurantNav } from "@/components/RestaurantGuard";
import { FeatureGate } from "@/components/FeatureGate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useStaff } from "@/hooks/use-staff";
import { supabase } from "@/integrations/supabase/client";
import { adjustLoyalty, deleteLoyaltyAccount, saveLoyaltySettings } from "@/lib/loyalty.functions";
import { loyaltySettings, pointsValue, type LoyaltySettings } from "@/lib/loyalty";

export const Route = createFileRoute("/_authenticated/espace/$slug/fidelite")({
  head: () => ({ meta: [{ title: "Fidélité — LC Loyalty" }, { name: "robots", content: "noindex" }] }),
  component: () => <RestaurantGuard level="manager"><Gated /></RestaurantGuard>,
});

function Gated() {
  const { slug } = Route.useParams();
  return <FeatureGate slug={slug} feature="loyalty"><Page /></FeatureGate>;
}

const fmt = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

function Page() {
  const { slug } = Route.useParams();
  const { restaurants, isAgency } = useStaff();
  const me = restaurants.find((r) => r.slug === slug);
  const restaurantId = me?.id;
  const settings = loyaltySettings((me?.config as { loyalty?: Partial<LoyaltySettings> } | undefined)?.loyalty);
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const key = ["loyalty-accounts", restaurantId];
  const { data: accounts = [] } = useQuery({
    queryKey: key, enabled: !!restaurantId,
    queryFn: async () => {
      const { data, error } = await supabase.from("loyalty_accounts").select("id,name,phone_key,email,balance,last_activity_at,created_at").eq("restaurant_id", restaurantId!).order("balance", { ascending: false }).limit(500);
      if (error) throw error; return data;
    },
  });
  const adjust = useServerFn(adjustLoyalty);
  const del = useServerFn(deleteLoyaltyAccount);
  const adj = useMutation({
    mutationFn: (v: { accountId: string; points: number; note: string }) => adjust({ data: { restaurantId: restaurantId!, ...v } }),
    onSuccess: () => { toast.success("Solde ajusté"); qc.invalidateQueries({ queryKey: key }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erreur"),
  });
  const rm = useMutation({
    mutationFn: (accountId: string) => del({ data: { restaurantId: restaurantId!, accountId } }),
    onSuccess: () => { toast.success("Compte supprimé"); qc.invalidateQueries({ queryKey: key }); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erreur"),
  });
  const q = search.replace(/\s/g, "").toLowerCase();
  const shown = accounts.filter((a) => !q || a.phone_key.includes(q.replace(/\D/g, "") || "§") || (a.name ?? "").toLowerCase().includes(q));
  const total = accounts.reduce((s, a) => s + a.balance, 0);

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 sm:p-8">
      <RestaurantNav slug={slug} />
      <div>
        <h1 className="flex items-center gap-2 text-3xl"><Gift className="h-7 w-7" /> Fidélité</h1>
        <p className="mt-1 text-muted-foreground">{accounts.length} membres · {total} points en circulation ({fmt(pointsValue(total, settings))}). {settings.pointsPerEuro} pt par €, 100 pts = {fmt(settings.euroPer100)}.</p>
      </div>
      {isAgency && restaurantId && <SettingsForm restaurantId={restaurantId} initial={settings} />}
      <Input placeholder="Rechercher par nom ou téléphone" value={search} onChange={(e) => setSearch(e.target.value)} className="h-12" />
      <div className="space-y-2">
        {shown.length === 0 && <p className="text-muted-foreground">Aucun membre.</p>}
        {shown.map((a) => (
          <div key={a.id} className="grid gap-3 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <div className="min-w-0">
              <p className="truncate font-medium">{a.name || "Client"} · …{a.phone_key.slice(-4)}</p>
              <p className="text-sm text-muted-foreground">{a.balance} pts ({fmt(pointsValue(a.balance, settings))}) · dernière activité {new Date(a.last_activity_at).toLocaleDateString("fr-FR")}</p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="h-12" disabled={adj.isPending} onClick={() => {
                const p = Number(prompt("Points à ajouter (négatif pour retirer) :", "0")); if (!p) return;
                const note = prompt("Motif de l'ajustement :", "") ?? ""; if (note.trim().length < 3) { toast.error("Motif obligatoire (3 caractères min.)"); return; }
                adj.mutate({ accountId: a.id, points: Math.trunc(p), note });
              }}>Ajuster</Button>
              <Button variant="outline" className="h-12" aria-label="Supprimer le compte" disabled={rm.isPending} onClick={() => { if (confirm("Supprimer définitivement ce compte fidélité et ses points (demande RGPD) ?")) rm.mutate(a.id); }}><Trash2 className="h-4 w-4" /></Button>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}

function SettingsForm({ restaurantId, initial }: { restaurantId: string; initial: LoyaltySettings }) {
  const save = useServerFn(saveLoyaltySettings);
  const [s, setS] = useState(initial);
  useEffect(() => setS(initial), [restaurantId]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = useMutation({ mutationFn: () => save({ data: { restaurantId, settings: s } }), onSuccess: () => toast.success("Règles enregistrées — rechargez la page pour les voir partout"), onError: (e) => toast.error(e instanceof Error ? e.message : "Erreur") });
  const num = (k: keyof LoyaltySettings, label: string, step = "1") => (
    <div><Label htmlFor={`l-${k}`}>{label}</Label><Input id={`l-${k}`} type="number" step={step} className="h-12" value={String(s[k])} onChange={(e) => setS({ ...s, [k]: Number(e.target.value) })} /></div>
  );
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="text-xl">Règles du programme (agence)</h2>
      <div>
        <Label htmlFor="l-label">Nom du programme affiché aux clients</Label>
        <Input id="l-label" className="h-12" maxLength={40} value={s.label} placeholder="Fidélité + nom du restaurant" onChange={(e) => setS({ ...s, label: e.target.value })} />
        <p className="mt-1 text-xs text-muted-foreground">
          Vide : « Fidélité » suivi du nom de l'établissement. Ex. « Le Club Tacos House », « Fidélité Maison ».
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {num("pointsPerEuro", "Points gagnés par euro", "0.1")}
        {num("euroPer100", "Valeur de 100 points (€)", "0.1")}
        {num("minPoints", "Minimum de points pour utiliser")}
        {num("expiryMonths", "Expiration après inactivité (mois)")}
      </div>
      <label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={s.stackWithPromo} onChange={(e) => setS({ ...s, stackWithPromo: e.target.checked })} />Cumulable avec les codes promo et remises automatiques</label>
      <p className="rounded-md border border-border bg-muted/40 p-3 text-sm"><span className="font-medium">Cagnotte utilisable uniquement avec un paiement par carte bancaire.</span><span className="mt-1 block text-xs text-muted-foreground">Les points se gagnent sur toutes les commandes payées. Pour les dépenser : paiement en ligne par carte (Stripe ou Mollie), terminal de carte connecté à la borne, ou règlement 100 % carte en caisse. Espèces, tickets restaurant, paiement sur place, PayPal et QR code : sans cagnotte.</span></p>
      <Button className="h-12" disabled={m.isPending} onClick={() => m.mutate()}>Enregistrer les règles</Button>
    </section>
  );
}
