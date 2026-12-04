import { Plus, Trash2, Zap } from "lucide-react";
import type { AutoDiscount, OrderModeKey } from "@/lib/promo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";

type Target = { id: string; label: string; items: { id: string; name: string }[] };
const MODES: [OrderModeKey, string][] = [["delivery", "Livraison"], ["pickup", "À emporter"], ["dine_in", "Sur place"]];
const DAYS: [number, string][] = [[1, "Lun"], [2, "Mar"], [3, "Mer"], [4, "Jeu"], [5, "Ven"], [6, "Sam"], [0, "Dim"]];
const CHANNELS: ["web" | "kiosk", string][] = [["web", "Site"], ["kiosk", "Borne"]];
const flip = <T,>(arr: T[] | undefined, v: T) => (arr ?? []).includes(v) ? (arr ?? []).filter((x) => x !== v) : [...(arr ?? []), v];
const chip = "flex min-h-11 items-center gap-2 rounded-md border border-input px-3 text-sm";

/** Remises appliquées automatiquement au panier (sans code). Le serveur recalcule toujours le montant. */
export function AutoDiscountsEditor({ value, onChange, agency, targets, campaign = false }: { value: AutoDiscount[]; onChange: (v: AutoDiscount[]) => void; agency: boolean; targets: Target[]; campaign?: boolean }) {
  const set = (i: number, patch: Partial<AutoDiscount>) => onChange(value.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const add = () => onChange([...value, { id: `${campaign ? "c" : "r"}${Date.now().toString(36)}`, enabled: true, name: "", kind: "percent", value: 10, minOrder: 0, modes: [], channels: campaign ? ["web"] : [], days: [], start: "", end: "", paymentMethod: "all", ...(campaign ? { campaignOnly: true } : {}) }]);
  return (
    <div className="space-y-3">
      <Label className="flex items-center gap-2 text-base"><Zap className="h-4 w-4 text-primary" /> {campaign ? "Offres activées par le lien de l’e-mail" : "Remises automatiques (sans code)"}</Label>
      <p className="text-xs text-muted-foreground">{campaign ? "Ces offres ne s’appliquent qu’aux clients venus par leur lien de campagne, sur la commande en ligne. " : ""}Toutes les conditions cochées doivent être réunies ; une condition vide ne limite rien. Une seule remise s'applique : la plus avantageuse, non cumulable avec un code promo ni l'offre de premier achat. Horaires en heure de Paris.</p>
      {value.map((a, i) => (
        <div key={a.id} className="space-y-3 rounded-lg border border-border p-3">
          <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
            <Input maxLength={60} placeholder="Nom (ex. Happy hour)" value={a.name} onChange={(e) => set(i, { name: e.target.value })} aria-label="Nom de la remise" />
            <Switch checked={a.enabled} onCheckedChange={(v) => set(i, { enabled: v })} aria-label="Remise active" />
            <Button size="icon" variant="ghost" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="Supprimer la remise"><Trash2 /></Button>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <select value={a.kind} onChange={(e) => set(i, { kind: e.target.value as "percent" | "fixed" })} aria-label="Type de remise" className="h-9 rounded-md border border-input bg-background px-3 text-sm">
              <option value="percent">Pourcentage (%)</option><option value="fixed">Montant fixe (€)</option></select>
            <Input type="number" min={0} step="0.5" value={a.value} onChange={(e) => set(i, { value: Number(e.target.value) })} aria-label="Valeur de la remise" />
            <Input type="number" min={0} value={a.minOrder ?? 0} onChange={(e) => set(i, { minOrder: Number(e.target.value) })} aria-label="Montant minimum (€)" placeholder="Dès (€)" />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs font-medium text-muted-foreground">Moyen de paiement
              <select value={a.paymentMethod ?? "all"} onChange={(e) => set(i, { paymentMethod: e.target.value as "all" | "card" })} aria-label="Moyen de paiement" className="mt-1 h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                <option value="all">Tous les moyens de paiement</option><option value="card">Carte bancaire uniquement</option>
              </select>
            </label>
            <p className="self-end pb-2 text-xs text-muted-foreground">Si « Carte bancaire » est choisi, la remise est retirée sans bloquer la commande lorsque le client choisit un autre paiement.</p>
          </div>
          <div className="flex flex-wrap gap-2">{MODES.map(([m, l]) => <label key={m} className={chip}><input type="checkbox" className="h-5 w-5" checked={a.modes?.includes(m) ?? false} onChange={() => set(i, { modes: flip(a.modes, m) })} /> {l}</label>)}
            {!campaign && CHANNELS.map(([c, l]) => <label key={c} className={chip}><input type="checkbox" className="h-5 w-5" checked={a.channels?.includes(c) ?? false} onChange={() => set(i, { channels: flip(a.channels, c) })} /> {l}</label>)}</div>
          <div className="flex flex-wrap gap-2">{DAYS.map(([d, l]) => <label key={d} className={chip}><input type="checkbox" className="h-5 w-5" checked={a.days?.includes(d) ?? false} onChange={() => set(i, { days: flip(a.days, d) })} /> {l}</label>)}</div>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-muted-foreground">De<Input type="time" value={a.start ?? ""} onChange={(e) => set(i, { start: e.target.value })} aria-label="Heure de début" /></label>
            <label className="text-xs text-muted-foreground">À (exclu)<Input type="time" value={a.end ?? ""} onChange={(e) => set(i, { end: e.target.value })} aria-label="Heure de fin" /></label>
          </div>
          {agency ? (
            <details className="rounded-md border border-border p-2"><summary className="cursor-pointer text-sm font-semibold">Ciblage catégories / articles ({(a.scope?.categories?.length ?? 0) + (a.scope?.items?.length ?? 0) || "toute la commande"})</summary>
              <div className="mt-2 max-h-72 space-y-2 overflow-y-auto">{targets.map((t) => (
                <div key={t.id}>
                  <label className="flex min-h-11 items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5" checked={a.scope?.categories?.includes(t.id) ?? false} onChange={() => set(i, { scope: { ...a.scope, categories: flip(a.scope?.categories, t.id) } })} /> {t.label} (toute la catégorie)</label>
                  {!a.scope?.categories?.includes(t.id) && <div className="ml-7 grid gap-x-4 sm:grid-cols-2">{t.items.map((it) => <label key={it.id} className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={a.scope?.items?.includes(it.id) ?? false} onChange={() => set(i, { scope: { ...a.scope, items: flip(a.scope?.items, it.id) } })} /> {it.name}</label>)}</div>}
                </div>))}</div>
            </details>
          ) : (a.scope?.categories?.length || a.scope?.items?.length) ? <p className="text-xs text-muted-foreground">Ciblage défini par l'agence.</p> : null}
        </div>
      ))}
      <Button variant="outline" onClick={add}><Plus /> {campaign ? "Ajouter une offre e-mail" : "Ajouter une remise automatique"}</Button>
    </div>
  );
}
