import { RestaurantGuard, RestaurantNav } from "@/components/RestaurantGuard";
import { LcAiAssistant } from "@/components/LcAiAssistant";
import { LcAiAssistant } from "@/components/LcAiAssistant";
import { Crumbs } from "@/components/Crumbs";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRightLeft, ArrowUp, Copy, Eye, EyeOff, FileUp, FlaskConical, GripVertical, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useStaff } from "@/hooks/use-staff";
import { loadMenu, saveMenu } from "@/lib/menu-admin.functions";
import { analyzeMenu } from "@/lib/menu-import.functions";
import { readMenuFile } from "@/lib/menu-import";
import { mergeMenu, menuMergeSummaryText } from "@/lib/menu-merge";
import { moveMenuItem } from "@/lib/menu-move";
import { baseCategories } from "@/lib/catalogs";
import { removableChoices, type Category, type MenuItem } from "@/lib/menu";
import { ThemeToggle } from "@/lib/theme";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AllergenBadges, AllergenPicker } from "@/components/Allergens";
import { DishPhoto } from "@/components/DishPhoto";
import { ItemScheduleEditor } from "@/components/ItemScheduleEditor";
import { pretranslateMenu } from "@/lib/menu-translate.functions";
import { FOREIGN_LANGS, LANG_NAMES, missingTranslations, type ForeignLang } from "@/lib/i18n";
import { Languages, PackageX } from "lucide-react";
import { setSoldOut, useSoldOut } from "@/lib/stock";
import { useOptionData } from "@/lib/menu-options-live";
import { ItemOptionsEditor, OptionGroupsPanel } from "@/components/MenuOptionsEditor";
import { PRESET_DRINKS } from "@/lib/drinks-preset";
import { MoneyProvider } from "@/lib/money-context";
import { currencyOf, currencyUnit, formatMoney, moneyDecimals } from "@/lib/money";
import { MenuSimulation } from "@/components/MenuSimulation";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MenuTemplatePicker } from "@/components/MenuTemplatePicker";
import { MenuTemplatePanel } from "@/components/MenuTemplatePanel";
import { TemplateOptionsEditor } from "@/components/TemplateOptionsEditor";
import { listMenuTemplates } from "@/lib/menu-templates.functions";
import type { MenuTemplate } from "@/lib/menu-templates";

export const Route = createFileRoute("/_authenticated/espace/$slug/carte")({
  head: () => ({
    meta: [
      { title: "Gestion de la carte — Back-office restaurant" },
      { name: "description", content: "Créer et modifier les catégories, plats et prix de votre restaurant." },
      { property: "og:title", content: "Gestion de la carte" },
      { property: "og:description", content: "Back-office de la carte du restaurant." },
      { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => <RestaurantGuard level="manager"><MenuEditor /></RestaurantGuard>,
});

const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 8)}`;
function move<T>(a: T[], i: number, d: number) { const b = [...a]; const j = i + d; if (j < 0 || j >= b.length) return b; [b[i], b[j]] = [b[j]!, b[i]!]; return b; }

function MenuEditor() {
  const { slug } = Route.useParams();
  const { loading, restaurants } = useStaff();
  const r = restaurants.find((x) => x.slug === slug);
  const soldOut = useSoldOut(r?.id);
  const opt = useOptionData(r?.id);
  const currency = currencyOf(r as { config?: { currency?: string } | null } | undefined);
  const canManage = r?.role === "agency" || r?.role === "manager";
  const agency = r?.role === "agency";
  const load = useServerFn(loadMenu);
  const save = useServerFn(saveMenu);
  const analyze = useServerFn(analyzeMenu);
  const translate = useServerFn(pretranslateMenu);
  const listTemplates = useServerFn(listMenuTemplates);
  const [templates, setTemplates] = useState<MenuTemplate[]>([]);
  const [translating, setTranslating] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<Category[] | null>(null);
  const [custom, setCustom] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [candidate, setCandidate] = useState<Category[] | null>(null);
  const [importSummary, setImportSummary] = useState<string | null>(null);
  const [simulation, setSimulation] = useState(false);
  const [dragCat, setDragCat] = useState<number | null>(null);
  const [dragOverCat, setDragOverCat] = useState<number | null>(null);

  useEffect(() => {
    if (!canManage || !r) return;
    listTemplates({ data: { restaurantId: r.id } }).then(setTemplates).catch((e) => toast.error(e.message));
    load({ data: { restaurantId: r.id } }).then((row) => {
      const m = row.menu as Category[] | null;
      setCustom(!!m?.length);
      setMenu(m?.length ? m : baseCategories(row.menu_key));
    }).catch((e) => toast.error(e.message));
  }, [canManage, r?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <p className="p-10 text-center text-muted-foreground">Chargement…</p>;
  if (!canManage) return <p className="p-10 text-center">Réservé au gérant. <Link to="/espace" className="underline">Retour</Link></p>;
  if (!menu) return <p className="p-10 text-center text-muted-foreground">Chargement de la carte…</p>;

  const update = (m: Category[]) => { setMenu(m); setDirty(true); };
  const setCat = (ci: number, c: Partial<Category>) => update(menu.map((x, i) => (i === ci ? { ...x, ...c } : x)));
  const setItem = (ci: number, ii: number, it: Partial<MenuItem>) =>
    setCat(ci, { items: menu[ci]!.items.map((x, i) => (i === ii ? { ...x, ...it } : x)) });

  const submit = async () => {
    setBusy(true);
    try { await save({ data: { restaurantId: r!.id, menu } }); setDirty(false); setCustom(true); toast.success("Carte enregistrée et en ligne"); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  };

  /** Traduit une seule fois les plats/catégories sans traduction ; le résultat est enregistré avec la carte. */
  const pretranslate = async (force = false) => {
    if (!r) return;
    const todo = force ? { items: menu.flatMap((c) => c.items), cats: menu } : missingTranslations(menu);
    if (!todo.items.length && !todo.cats.length) { toast.info("Toute la carte est déjà traduite"); return; }
    setTranslating(true);
    try {
      const items = todo.items.slice(0, 150).map((i) => ({ id: i.id, name: i.name, ...(i.desc ? { desc: i.desc } : {}) }));
      const res = await translate({ data: { restaurantId: r.id, items, categories: todo.cats.map((c) => ({ id: c.id, label: c.label })) } });
      const ti = new Map(res.items.map((x) => [x.id, x])); const tc = new Map(res.categories.map((x) => [x.id, x]));
      update(menu.map((c) => {
        const cl = tc.get(c.id);
        return { ...c, ...(cl ? { translations: { en: cl.en, es: cl.es, de: cl.de } } : {}), items: c.items.map((i) => { const t = ti.get(i.id); return t ? { ...i, translations: { en: t.en, es: t.es, de: t.de } } : i; }) };
      }));
      toast.success(`${res.items.length} plat(s) traduit(s) — relisez puis enregistrez la carte`);
      if (todo.items.length > 150) toast.info("Carte très longue : relancez « Pré-traduire » pour la suite");
    } catch (e) { toast.error((e as Error).message); } finally { setTranslating(false); }
  };
  const setTr = (ci: number, ii: number, l: ForeignLang, k: "name" | "description", v: string) => {
    const it = menu[ci]!.items[ii]!; const cur = it.translations?.[l] ?? { name: "" };
    setItem(ci, ii, { translations: { ...it.translations, [l]: { ...cur, [k]: v || (k === "name" ? "" : undefined) } } });
  };
  const missing = missingTranslations(menu).items.length;
  /** Réordonne les catégories par glisser-déposer : retire la catégorie source puis l'insère à la position cible. */
  const reorderCat = (from: number, to: number) => {
    if (from === to || from < 0 || to < 0 || from >= menu.length || to >= menu.length) return;
    const next = [...menu];
    const [c] = next.splice(from, 1);
    next.splice(to, 0, c!);
    update(next);
  };
  const mergedCandidate = candidate ? mergeMenu(menu, candidate) : null;

  const importFile = async (file?: File) => {
    if (!file || !r) return;
    if (importing) return;
    setImporting(true); setCandidate(null); setImportSummary(null);
    try {
      const pages = await readMenuFile(file);
      const result = await analyze({ data: { restaurantId: r.id, pages } });
      setCandidate(result);
      toast.success("Carte analysée : vérifiez les plats et les prix avant de valider");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Import impossible"); }
    finally { setImporting(false); if (input.current) input.current.value = ""; }
  };

  return (
    <MoneyProvider currency={currency}>
      <div className="admin-menu mx-auto max-w-4xl p-6 pb-28">
        <div className="flex items-center justify-between gap-3"><Crumbs slug={slug} page="Carte" /><ThemeToggle /></div>
      <LcAiAssistant restaurantName={r?.name ?? "Votre restaurant"} />
      <LcAiAssistant restaurantName={r?.name ?? "Votre restaurant"} />
      <RestaurantNav slug={slug} className="print:hidden" />
        <h1 className="mt-4 text-5xl">Carte · {r?.name}</h1>
        <Button className="mt-3" variant="outline" onClick={() => setSimulation(true)}><FlaskConical /> Tester le menu sans payer</Button>
        {agency && <div className="mt-3"><MenuTemplatePicker templates={templates} menu={menu} onApply={(next, count) => { update(next); toast.success(`Structure appliquée à ${count} plat(s) dans le brouillon`); }} /></div>}
        {r && <MenuSimulation key={r.id} open={simulation} onClose={() => setSimulation(false)} menu={menu} options={opt.data} soldOut={soldOut} name={r.name} dirty={dirty} />}
        {r?.role === "agency" && <MenuTemplatePanel restaurantId={r.id} name={r.name} onSaved={() => { void listTemplates({ data: { restaurantId: r.id } }).then(setTemplates).catch((e) => toast.error(e.message)); }} />}
        <p className="text-sm text-muted-foreground">
          {!menu.length ? "Carte vierge : déposez votre menu ci-dessous ou ajoutez vos catégories à la main." : custom ? "Carte personnalisée de ce restaurant." : "Vous partez de la carte de base : elle deviendra propre à ce restaurant dès le premier enregistrement."} Les modifications n'affectent aucun autre établissement.
        </p>

        {agency && <div className="mt-6 space-y-3">
          <input ref={input} className="sr-only" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.csv,application/pdf,image/jpeg,image/png,image/webp,text/plain,text/csv" onChange={(e) => void importFile(e.target.files?.[0])} aria-label="Choisir une carte à importer" />
          <div role="button" tabIndex={0} onClick={() => input.current?.click()} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.current?.click(); } }}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(e) => { e.preventDefault(); setDragging(false); void importFile(e.dataTransfer.files[0]); }}
            className={`cursor-pointer rounded-xl border-2 border-dashed text-center transition-colors ${menu.length ? "p-6" : "p-10"} ${dragging ? "border-primary bg-primary/10" : "border-border hover:border-primary"}`}>
            <FileUp className={`mx-auto mb-2 text-primary ${menu.length ? "h-7 w-7" : "h-12 w-12"}`} />
            <p className={menu.length ? "font-semibold" : "font-display text-3xl"}>{importing ? "Analyse de la carte en cours…" : "Déposer un menu complet ou de nouveaux plats à ajouter avec l’IA"}</p>
            {!importing && <span className="mt-3 inline-flex h-10 items-center rounded-md bg-primary px-5 font-semibold text-primary-foreground">Choisir un fichier</span>}
            <p className="text-sm text-muted-foreground">PDF, photo, TXT ou CSV · 8 Mo maximum · 8 pages maximum</p>
          </div>
          {importSummary && <p role="status" className="border-l-4 border-primary bg-primary/5 p-4 text-sm">{importSummary} · Modifications non publiées : enregistrez la carte après vérification.</p>}
          <Dialog open={Boolean(candidate)} onOpenChange={(isOpen) => { if (!isOpen) setCandidate(null); }}>
          {candidate && mergedCandidate && <DialogContent className="flex max-h-[85dvh] flex-col overflow-y-auto sm:max-w-2xl">
            <DialogHeader><DialogTitle>Carte proposée · {candidate.reduce((n, c) => n + c.items.length, 0)} plats</DialogTitle>
            <DialogDescription>Relisez les prix, intitulés, suppléments et allergènes détectés : l'analyse peut se tromper. Votre carte actuelle reste en ligne jusqu'à l'enregistrement.</DialogDescription></DialogHeader>
            <MenuTemplatePicker templates={templates} menu={candidate} onApply={(next, count) => { setCandidate(next); toast.success(`Structure appliquée à ${count} plat(s) — vérifiez les choix et leurs prix`); }} />
            {!templates.length && <p className="text-sm text-muted-foreground">Aucun modèle disponible. L’agence peut définir un restaurant comme modèle depuis sa fiche ou sa carte.</p>}
            <div className="mt-3 max-h-64 shrink-0 overflow-auto border-y border-border py-2 text-sm">
              {candidate.map((c) => <div key={c.id} className="mb-3"><strong>{c.label}</strong>{c.items.map((it) => <div key={it.id} className="flex justify-between gap-3 border-b border-border/50 py-1"><span>{it.name}<AllergenBadges ids={it.allergens} className="mt-1" /></span><span className="shrink-0">{formatMoney(it.price, currency)}</span></div>)}</div>)}
            </div>
            <div className="space-y-2 border-l-4 border-primary bg-primary/5 p-3 text-sm">
              <p className="font-semibold">Ajout sans écraser · {menuMergeSummaryText(mergedCandidate.summary)}</p>
              <p>Les plats actuels gardent leurs prix et réglages. Les noms identiques, sans distinction de majuscules ni d’espaces autour, sont ignorés.</p>
            </div>
            <div className="grid gap-2">
              <Button className="h-auto min-h-12 whitespace-normal" disabled={mergedCandidate.summary.addedItems === 0} onClick={() => {
                update(mergedCandidate.menu); setImportSummary(menuMergeSummaryText(mergedCandidate.summary)); setCandidate(null);
                toast.success("Nouveautés ajoutées au brouillon — pensez à enregistrer la carte");
              }}><Plus /> Ajouter à la carte existante</Button>
              <Button variant="outline" className="h-auto min-h-12 whitespace-normal" onClick={() => {
                const replacement = candidate.map((c) => ({ ...c, id: crypto.randomUUID(), items: c.items.map((i) => ({ ...i, id: crypto.randomUUID() })) }));
                update(replacement); setCandidate(null); setImportSummary(null); setOpen(replacement[0]?.id ?? null);
                toast.info("Carte remplacée dans le brouillon — vérifiez puis enregistrez");
              }}>Remplacer toute la carte</Button>
              <p className="text-center text-xs text-muted-foreground">Remplacer retire tous les catégories et plats actuels du brouillon.</p>
              <Button variant="secondary" className="min-h-12" onClick={() => setCandidate(null)}>Annuler l'import</Button>
            </div>
          </DialogContent>}
          </Dialog>
        </div>}

        {menu.length > 0 && <div className="mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-4">
          <Languages className="h-6 w-6 text-primary" />
          <div className="min-w-0 flex-1"><p className="font-semibold">Carte en anglais, espagnol et allemand</p>
            <p className="text-sm text-muted-foreground">{missing ? `${missing} plat(s) sans traduction complète.` : "Tous les plats sont traduits."} La traduction est faite une seule fois puis enregistrée : aucun coût quand les clients changent de langue.</p></div>
          <Button onClick={() => pretranslate()} disabled={translating}><Languages /> {translating ? "Traduction…" : "Pré-traduire"}</Button>
          {!missing && <Button variant="ghost" onClick={() => { if (confirm("Retraduire toute la carte ? Vos corrections de traduction seront remplacées.")) void pretranslate(true); }} disabled={translating}>Tout retraduire</Button>}
        </div>}

        {agency && (() => {
          const ids = new Set(menu.flatMap((c) => c.items.map((i) => i.id)));
          const toggle = (d: (typeof PRESET_DRINKS)[number]) => {
            if (ids.has(d.id)) { update(menu.map((c) => ({ ...c, items: c.items.filter((i) => i.id !== d.id) }))); return; }
            const ci = menu.findIndex((c) => /boisson/i.test(c.label));
            if (ci < 0) update([...menu, { id: uid("cat"), label: "Boissons", items: [{ id: d.id, name: d.name, price: d.price }] }]);
            else setCat(ci, { items: [...menu[ci]!.items, { id: d.id, name: d.name, price: d.price }] });
          };
          return <details className="mt-6 rounded-xl border border-border bg-card p-4">
            <summary className="cursor-pointer font-semibold">Boissons prêtes à ajouter · {PRESET_DRINKS.filter((d) => ids.has(d.id)).length}/{PRESET_DRINKS.length} proposées</summary>
            <p className="mt-1 text-sm text-muted-foreground">Touchez une boisson pour l'ajouter à la catégorie « Boissons » (créée si besoin), touchez à nouveau pour la retirer. Prix modifiable ensuite, puis enregistrez la carte.</p>
            <div className="mt-3 flex flex-wrap gap-2">{PRESET_DRINKS.map((d) => <Button key={d.id} size="sm" className="min-h-10" variant={ids.has(d.id) ? "default" : "outline"} aria-pressed={ids.has(d.id)} onClick={() => toggle(d)}>{ids.has(d.id) ? "✓ " : "+ "}{d.name}</Button>)}</div>
          </details>;
        })()}

        {r && <OptionGroupsPanel agency={agency} canEditPrices={canManage} restaurantId={r.id} data={opt.data} reload={opt.reload} />}

        {menu.length > 1 && <p className="mt-6 flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm font-semibold text-primary"><GripVertical className="h-5 w-5 shrink-0" /> Astuce : attrapez la poignée ⋮⋮ d'une catégorie et glissez-la pour changer son ordre.</p>}
        <div className="mt-3 space-y-3">
          {menu.map((c, ci) => (
            <section key={c.id}
              onDragOver={(e) => { if (dragCat !== null) { e.preventDefault(); setDragOverCat(ci); } }}
              onDragLeave={() => setDragOverCat((cur) => (cur === ci ? null : cur))}
              onDrop={(e) => { e.preventDefault(); if (dragCat !== null) { reorderCat(dragCat, ci); toast.success(`Catégorie « ${c.label} » déplacée — pensez à enregistrer la carte`); } setDragCat(null); setDragOverCat(null); }}
              className={`rounded-xl border bg-card transition-shadow ${dragOverCat === ci && dragCat !== null && dragCat !== ci ? "border-primary ring-2 ring-primary/60" : "border-border"} ${dragCat === ci ? "opacity-60" : ""}`}>
              <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 p-3 sm:flex sm:flex-wrap">
                <span
                  draggable
                  onDragStart={(e) => { setDragCat(ci); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", c.id); }}
                  onDragEnd={() => { setDragCat(null); setDragOverCat(null); }}
                  title="Glisser pour déplacer cette catégorie"
                  aria-label={`Glisser pour déplacer la catégorie ${c.label}`}
                  className="flex h-11 w-9 cursor-grab items-center justify-center rounded-md border border-primary/50 bg-primary/15 text-primary active:cursor-grabbing">
                  <GripVertical className="h-5 w-5" />
                </span>
                <Input value={c.label} onChange={(e) => setCat(ci, { label: e.target.value })} className="min-w-0 font-semibold sm:max-w-xs" aria-label="Nom de la catégorie" />
                <span className="text-sm text-muted-foreground">{c.items.length} plat(s) · {c.items.filter((i) => i.image).length} photo(s)</span>
                <div className="col-span-3 flex justify-end gap-1 sm:ml-auto">
                  <Button size="icon" variant="ghost" onClick={() => update(move(menu, ci, -1))} aria-label="Monter"><ArrowUp /></Button>
                  <Button size="icon" variant="ghost" onClick={() => update(move(menu, ci, 1))} aria-label="Descendre"><ArrowDown /></Button>
                  <Button disabled={!agency && c.items.length > 0} size="icon" variant="ghost" title="Dupliquer la catégorie et ses plats" aria-label={`Dupliquer la catégorie ${c.label}`} onClick={() => {
                    const copy: Category = { ...c, id: uid("cat"), label: `${c.label} (copie)`, items: c.items.map((i) => ({ ...i, id: uid("item"), image: undefined })) };
                    update([...menu.slice(0, ci + 1), copy, ...menu.slice(ci + 1)]); setOpen(copy.id); toast.success(`Catégorie « ${c.label} » dupliquée — pensez à enregistrer la carte`);
                  }}><Copy /></Button>
                  <Button size="icon" variant="ghost" onClick={() => { if (confirm(`Supprimer la catégorie « ${c.label} » et ses plats ?`)) update(menu.filter((_, i) => i !== ci)); }} disabled={!agency && c.items.length > 0} aria-label="Supprimer la catégorie"><Trash2 /></Button>
                  <Button size="sm" variant="secondary" onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? "Fermer" : "Plats"}</Button>
                </div>
              </div>
              {open === c.id && (
                <div className="space-y-2 border-t border-border p-3">
                  {c.items.map((it, ii) => (
                    <div key={it.id} className={`grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-lg border border-border p-3 lg:grid-cols-[minmax(0,1fr)_7rem_auto] ${it.hidden ? "opacity-50" : ""}`}>
                      <div className="col-span-2 min-w-0 space-y-2 lg:col-span-1">
                        <DishPhoto restaurantId={r!.id} item={it} onChange={(image) => setItem(ci, ii, { image })} />
                        <Input value={it.name} onChange={(e) => setItem(ci, ii, { name: e.target.value })} aria-label="Nom du plat" />
                        <Textarea rows={2} value={it.desc ?? ""} placeholder="Description" onChange={(e) => setItem(ci, ii, { desc: e.target.value })} />
                        <ItemScheduleEditor schedule={it.schedule} onChange={(schedule) => setItem(ci, ii, { schedule })} />
                        <div className="space-y-1">
                          <label className="flex flex-wrap items-center gap-2 text-xs font-semibold">Ingrédients retirables par le client
                            <select className="min-h-10 rounded-md border border-input bg-background px-2 text-sm" value={it.removable === undefined ? "auto" : it.removable.length ? "custom" : "none"} onChange={(e) => { const v = e.target.value; setItem(ci, ii, { removable: v === "auto" ? undefined : v === "none" ? [] : (it.removable?.length ? it.removable : removableChoices(it).map((c) => c.label)) }); }} aria-label="Mode de personnalisation des ingrédients">
                              <option value="auto">Automatique (d'après la description)</option>
                              <option value="custom">Liste personnalisée</option>
                              <option value="none">Aucun retrait possible</option>
                            </select>
                          </label>
                          {it.removable !== undefined && <Input value={it.removable.join(", ")} placeholder="Ex. Oignons, Ciboulette, Coriandre" onChange={(e) => setItem(ci, ii, { removable: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} aria-label="Ingrédients retirables, séparés par des virgules" />}
                          {it.removable !== undefined && it.removable.length === 0 && <p className="text-xs text-muted-foreground">Liste vide : le client ne pourra retirer aucun ingrédient. Tapez des ingrédients ci-dessus ou passez en mode automatique.</p>}
                          {it.removable === undefined && <p className="text-xs text-muted-foreground">Les ingrédients de la description seront proposés au retrait ; tout le reste du plat n'est pas modifiable.</p>}
                        </div>
                        <label className="flex items-center gap-2 text-xs font-semibold">TVA <select disabled={!agency} className="min-h-10 rounded-md border border-input bg-background px-2 text-sm" value={it.vatRate ?? ""} onChange={(e) => setItem(ci, ii, { vatRate: e.target.value ? (Number(e.target.value) as 5.5 | 10 | 20) : undefined })}><option value="">Taux par défaut</option><option value="5.5">5,5 % (vente à emporter différée)</option><option value="10">10 % (restauration)</option><option value="20">20 % (alcools)</option></select></label>
                        <ItemOptionsEditor agency={agency} canEditPrices={canManage} restaurantId={r!.id} productId={it.id} data={opt.data} reload={opt.reload} />
                        {canManage && !!it.options?.length && <TemplateOptionsEditor agency={agency} options={it.options} onChange={(options) => setItem(ci, ii, { options })} />}
                        {!!it.options?.length && <p className="text-xs text-muted-foreground">Options conservées : {it.options.map((o) => o.label).join(" · ")}</p>}
                        <div className="space-y-2 rounded-md border border-dashed border-border p-2">
                          <p className="text-xs font-semibold text-muted-foreground">Détails du plat · allergènes et langues, dépliez pour modifier</p>
                          <details className="rounded-md border border-border p-2"><summary className="cursor-pointer text-xs font-semibold">Allergènes (14 allergènes INCO) · {it.allergens === undefined ? <span className="text-destructive">non renseignés</span> : it.allergens.length ? `${it.allergens.length} coché(s)` : "aucun"}</summary>
                            <div className="mt-2">{it.allergens === undefined && <button type="button" className="mb-2 text-xs font-semibold underline" onClick={() => setItem(ci, ii, { allergens: [] })}>Marquer « aucun allergène »</button>}<AllergenPicker value={it.allergens ?? []} onChange={(v) => setItem(ci, ii, { allergens: v })} /></div>
                          </details>
                          <details className="rounded-md border border-border p-2"><summary className="cursor-pointer text-xs font-semibold">Traductions · {FOREIGN_LANGS.filter((l) => it.translations?.[l]?.name).length}/3</summary>
                            <div className="mt-2 space-y-3">{FOREIGN_LANGS.map((l) => <div key={l} className="space-y-1"><p className="text-xs font-semibold text-muted-foreground">{LANG_NAMES[l]}</p>
                              <Input value={it.translations?.[l]?.name ?? ""} placeholder={it.name} onChange={(e) => setTr(ci, ii, l, "name", e.target.value)} aria-label={`Nom en ${LANG_NAMES[l]}`} />
                              {it.desc && <Textarea rows={2} value={it.translations?.[l]?.description ?? ""} placeholder={it.desc} onChange={(e) => setTr(ci, ii, l, "description", e.target.value)} aria-label={`Description en ${LANG_NAMES[l]}`} />}</div>)}</div>
                          </details>
                        </div>
                      </div>
                      <div>
                        <Input disabled={!canManage} type="number" step={moneyDecimals(currency) ? "0.1" : "50"} min="0" value={it.price} onChange={(e) => setItem(ci, ii, { price: Math.max(0, Number(e.target.value)) })} aria-label="Prix" />
                        <span className="text-xs text-muted-foreground">Prix {currencyUnit(currency)}</span>
                      </div>
                      <div className="col-span-2 flex flex-wrap items-start justify-end gap-1 lg:col-span-1">
                        <Button size="sm" variant={soldOut.has(it.id) ? "destructive" : "outline"} className="min-h-10" onClick={async () => { const on = !soldOut.has(it.id); try { await setSoldOut(r!.id, it.id, on); toast.success(on ? `${it.name} : épuisé` : `${it.name} : disponible`); } catch { toast.error("Modification impossible"); } }} title="Effet immédiat sur le site, la borne et le menu QR, sans enregistrer la carte"><PackageX /> {soldOut.has(it.id) ? "Épuisé" : "Marquer épuisé"}</Button>
                        <Button size="icon" variant="ghost" onClick={() => setItem(ci, ii, { hidden: !it.hidden })} aria-label={it.hidden ? "Afficher" : "Masquer"} title={it.hidden ? "Indisponible — cliquer pour afficher" : "Masquer (rupture)"}>{it.hidden ? <EyeOff /> : <Eye />}</Button>
                        <Button size="icon" variant="ghost" onClick={() => setCat(ci, { items: move(c.items, ii, -1) })} aria-label="Monter"><ArrowUp /></Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon" variant="ghost" disabled={menu.length < 2} title={menu.length < 2 ? "Ajoutez une autre catégorie pour déplacer ce plat" : "Déplacer vers une autre catégorie"} aria-label={`Déplacer le plat ${it.name}`}><ArrowRightLeft /></Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="max-w-[calc(100vw-2rem)]">
                            <DropdownMenuLabel>Catégorie de destination</DropdownMenuLabel>
                            {menu.filter((destination) => destination.id !== c.id).map((destination) => (
                              <DropdownMenuItem key={destination.id} className="min-h-12 whitespace-normal break-words" onSelect={() => {
                                const next = moveMenuItem(menu, c.id, it.id, destination.id);
                                if (next === menu) return;
                                update(next); setOpen(destination.id);
                                toast.success(`« ${it.name} » déplacé vers « ${destination.label} » — pensez à enregistrer la carte`);
                              }}>{destination.label}</DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                        <Button size="icon" variant="ghost" disabled={!agency} title="Dupliquer le plat" aria-label={`Dupliquer le plat ${it.name}`} onClick={() => {
                          const copy: MenuItem = { ...it, id: uid(it.id), name: `${it.name} (copie)`, image: undefined };
                          setCat(ci, { items: [...c.items.slice(0, ii + 1), copy, ...c.items.slice(ii + 1)] }); toast.success(`« ${it.name} » dupliqué — pensez à enregistrer la carte`);
                        }}><Copy /></Button>
                        <Button size="icon" variant="ghost" onClick={() => setCat(ci, { items: c.items.filter((_, i) => i !== ii) })} disabled={!agency} aria-label="Supprimer le plat"><Trash2 /></Button>
                      </div>
                    </div>
                  ))}
                  <Button disabled={!agency} variant="secondary" onClick={() => setCat(ci, { items: [...c.items, { id: uid(c.id), name: "Nouveau plat", price: 0 }] })}><Plus /> Ajouter un plat</Button>
                </div>
              )}
            </section>
          ))}
        </div>
        <Button className="mt-4" variant="secondary" onClick={() => { const id = uid("cat"); update([...menu, { id, label: "Nouvelle catégorie", items: [] }]); setOpen(id); }}><Plus /> Ajouter une catégorie</Button>
        {custom && agency && (
          <Button className="ml-2 mt-4" variant="ghost" onClick={async () => {
            if (!confirm("Revenir à la carte de base ? Vos modifications seront perdues.")) return;
            await save({ data: { restaurantId: r!.id, menu: null } }); toast.success("Carte de base rétablie"); location.reload();
          }}>Revenir à la carte de base</Button>
        )}

        <div className="fixed inset-x-0 bottom-0 border-t border-border bg-background/95 p-4 backdrop-blur">
          <div className="mx-auto grid max-w-4xl gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
            <span className="min-w-0 text-xs text-muted-foreground sm:text-sm">{dirty ? "Modifications non enregistrées" : "À jour"} · les catégories vides et plats masqués n'apparaissent pas aux clients</span>
            <Button onClick={submit} disabled={busy || !dirty}><Save /> {busy ? "Enregistrement…" : "Enregistrer la carte"}</Button>
          </div>
        </div>
      </div>
    </MoneyProvider>
  );
}
