import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BookmarkPlus, LayoutTemplate, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deleteCampaignTemplate, listCampaignTemplates, saveCampaignTemplate, type CampaignTemplate } from "@/lib/campaign.functions";
import { discountLabel, type AutoDiscount } from "@/lib/promo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const templatesKey = ["campaign-templates"] as const;

/** Choisir un modèle enregistré pour pré-remplir une nouvelle offre et son message. */
export function CampaignTemplatePicker({ onApply }: { onApply: (t: CampaignTemplate) => void }) {
  const list = useServerFn(listCampaignTemplates);
  const remove = useServerFn(deleteCampaignTemplate);
  const { data, refetch } = useQuery({ queryKey: templatesKey, queryFn: () => list() });
  const [id, setId] = useState("");
  const chosen = data?.find((t) => t.id === id);
  if (!data?.length) return null;
  return <div className="mb-4 space-y-2 rounded-lg border border-dashed border-border p-3">
    <p className="flex items-center gap-2 text-sm font-medium"><LayoutTemplate className="size-4 text-primary" />Partir d’un modèle</p>
    <div className="flex flex-col gap-2 sm:flex-row">
      <select className="h-12 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm" value={id} onChange={(e) => setId(e.target.value)} aria-label="Modèle de campagne">
        <option value="">Choisir un modèle…</option>
        {data.map((t) => <option key={t.id} value={t.id}>{t.name} · {discountLabel(t.offer.kind, t.offer.value)}{t.source ? ` · ${t.source}` : ""}</option>)}
      </select>
      <Button className="min-h-12" disabled={!chosen} onClick={() => { if (chosen) { onApply(chosen); setId(""); } }}>Utiliser</Button>
      <Button variant="ghost" className="min-h-12" aria-label="Supprimer le modèle" disabled={!chosen} onClick={async () => {
        if (!chosen || !confirm(`Supprimer le modèle « ${chosen.name} » ?`)) return;
        try { await remove({ data: { id: chosen.id } }); setId(""); await refetch(); toast.success("Modèle supprimé"); } catch (e) { toast.error((e as Error).message); }
      }}><Trash2 /></Button>
    </div>
    {chosen && <p className="text-xs text-muted-foreground">Une nouvelle offre sera ajoutée avec ces conditions et ce message ; enregistrez les offres pour la valider. Les plats ou catégories absents de cette carte sont ignorés.</p>}
  </div>;
}

/** Enregistre l'offre sélectionnée et son message comme modèle. */
export function SaveTemplateButton({ restaurantId, offer, subject, body, onSaved }: { restaurantId: string; offer: AutoDiscount; subject: string; body: string; onSaved: () => void }) {
  const save = useServerFn(saveCampaignTemplate);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open) return <Button variant="outline" className="min-h-11" onClick={() => { setName(offer.name); setOpen(true); }}><BookmarkPlus />Enregistrer comme modèle</Button>;
  return <div className="flex flex-col gap-2 sm:flex-row">
    <Input className="min-h-11" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Nom du modèle" aria-label="Nom du modèle" autoFocus />
    <Button className="min-h-11" disabled={busy || name.trim().length < 2 || subject.trim().length < 3 || body.trim().length < 5} onClick={async () => {
      setBusy(true);
      try { await save({ data: { name, sourceRestaurantId: restaurantId, subject, body, offer } }); toast.success("Modèle enregistré"); setOpen(false); onSaved(); }
      catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
    }}>Enregistrer</Button>
    <Button variant="ghost" className="min-h-11" onClick={() => setOpen(false)}>Annuler</Button>
  </div>;
}
