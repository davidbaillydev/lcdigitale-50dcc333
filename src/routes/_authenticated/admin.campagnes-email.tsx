import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { queryOptions, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, CreditCard, Mail, Save, Store, Users } from "lucide-react";
import { toast } from "sonner";
import { Crumbs } from "@/components/Crumbs";
import { ThemeToggle } from "@/lib/theme";
import { getAgencyPublicDomain, listAgencyRestaurants } from "@/lib/agency.functions";
import { getCampaignRestaurant, saveCampaignOffers } from "@/lib/campaign.functions";
import { campaignOfferUrl, discountLabel, isScoped, type AutoDiscount } from "@/lib/promo";
import { campaignHtml } from "@/lib/email-templates";
import { AutoDiscountsEditor } from "@/components/AutoDiscountsEditor";
import { EmailCampaignPanel } from "@/components/EmailCampaignPanel";
import { Button } from "@/components/ui/button";
import { CampaignStatsTable } from "@/components/CampaignStatsTable";
import { CampaignTemplatePicker, SaveTemplateButton, templatesKey } from "@/components/CampaignTemplates";
import type { CampaignTemplate } from "@/lib/campaign.functions";

const initial = queryOptions({ queryKey: ["agency-restaurants", "campagnes-email"], queryFn: () => listAgencyRestaurants() });
const domainQuery = queryOptions({ queryKey: ["agency-public-domain", "campaigns"], queryFn: () => getAgencyPublicDomain() });

export const Route = createFileRoute("/_authenticated/admin/campagnes-email")({
  validateSearch: (s: Record<string, unknown>): { restaurant?: string | undefined } => ({ restaurant: typeof s["restaurant"] === "string" ? s["restaurant"] : undefined }),
  head: () => ({ meta: [
    { title: "Campagnes e-mail — LC Digitale" },
    { name: "description", content: "Créer par restaurant une offre sans code, choisir ses conditions et envoyer une campagne e-mail aux clients consentants." },
    { property: "og:title", content: "Campagnes e-mail — Console agence LC Digitale" },
    { property: "og:description", content: "Offres liées, paiement tous ou carte bancaire, ciblage et envois Brevo par restaurant." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(initial), context.queryClient.ensureQueryData(domainQuery)]),
  component: Page,
});

function messageDefaults(offer: AutoDiscount) {
  return {
    subject: `${discountLabel(offer.kind, offer.value)} exclusif sur votre commande en ligne`,
    body: `Profitez de ${discountLabel(offer.kind, offer.value)} sur votre commande en ligne. Votre avantage est déjà activé : aucun code à saisir, il apparaîtra directement dans votre panier.`,
  };
}

function Page() {
  useServerFn(listAgencyRestaurants);
  const navigate = useNavigate({ from: Route.fullPath });
  const { restaurant: selectedSlug } = Route.useSearch();
  const { data: restaurants } = useSuspenseQuery(initial);
  const { data: publicDomain } = useSuspenseQuery(domainQuery);
  const selected = restaurants.find((r) => r.slug === selectedSlug) ?? restaurants[0];
  const getRestaurant = useServerFn(getCampaignRestaurant);
  const saveOffers = useServerFn(saveCampaignOffers);
  const { data, refetch } = useQuery({
    queryKey: ["campaign-restaurant", selected?.id], enabled: !!selected,
    queryFn: () => getRestaurant({ data: { restaurantId: selected!.id } }),
  });
  const [offers, setOffers] = useState<AutoDiscount[]>([]);
  const [selectedOfferId, setSelectedOfferId] = useState<string>();
  const [message, setMessage] = useState({ subject: "", body: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!data) return;
    setOffers(data.offers.map((o) => ({ ...o })));
    setSelectedOfferId((id) => data.offers.some((o) => o.id === id) ? id : data.offers[0]?.id);
  }, [data]);
  const offer = offers.find((o) => o.id === selectedOfferId && o.campaignOnly);
  const pendingMessage = useRef<{ id: string; subject: string; body: string } | null>(null);
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!offer) return;
    const pending = pendingMessage.current;
    if (pending?.id === offer.id) { setMessage({ subject: pending.subject, body: pending.body }); return; }
    setMessage(messageDefaults(offer));
  }, [offer?.id, offer?.kind, offer?.value]); // eslint-disable-line react-hooks/exhaustive-deps
  const applyTemplate = (t: CampaignTemplate) => {
    if (!data) return;
    const known = new Set(data.targets.flatMap((c) => [c.id, ...c.items.map((i) => i.id)]));
    const id = `c${Date.now().toString(36)}`;
    const scope = t.offer.scope;
    const kept = scope ? { categories: (scope.categories ?? []).filter((x) => known.has(x)), items: (scope.items ?? []).filter((x) => known.has(x)) } : scope;
    const lost = isScoped(scope) && !isScoped(kept);
    const next: AutoDiscount = { ...t.offer, id, scope: kept, campaignOnly: true, channels: ["web"], ...(lost ? { enabled: false } : {}) };
    if (lost) toast.warning("Les plats ciblés par ce modèle n’existent pas sur cette carte : offre désactivée, choisissez de nouveaux plats.");
    pendingMessage.current = { id, subject: t.subject, body: t.body };
    setOffers((list) => [...list, next]);
    setSelectedOfferId(id);
    toast.success(`Modèle « ${t.name} » appliqué : enregistrez les offres pour l’utiliser`);
  };
  const link = selected && offer ? campaignOfferUrl(publicDomain, selected.slug, offer.id) : "";

  const save = async () => {
    if (!selected) return;
    setBusy(true);
    try {
      const res = await saveOffers({ data: { restaurantId: selected.id, offers: offers.map((o) => ({ ...o, campaignOnly: true, channels: ["web"] })) } });
      setOffers(res.offers);
      setSelectedOfferId((id) => res.offers.some((o) => o.id === id) ? id : res.offers.at(-1)?.id);
      await refetch(); toast.success("Offres de la campagne enregistrées");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Enregistrement impossible"); }
    finally { setBusy(false); }
  };

  return <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-8">
    <header className="flex items-center justify-between gap-3"><Crumbs page="Campagnes e-mail" /><ThemeToggle /></header>
    <div className="flex flex-wrap items-center gap-3"><Mail className="size-8 text-primary" /><div className="mr-auto"><h1 className="text-3xl font-semibold">Campagnes e-mail</h1><p className="text-sm text-muted-foreground">Une offre, ses conditions et ses envois, isolés pour chaque restaurant.</p></div><span className="rounded-full bg-muted px-3 py-1 text-sm text-muted-foreground">Brevo connecté</span></div>
    <div className="grid items-start gap-5 lg:grid-cols-[260px_minmax(0,1fr)]">
      <label className="space-y-2 text-sm font-medium lg:hidden">Restaurant de la campagne
        <select className="h-12 w-full rounded-md border border-input bg-background px-3" value={selected?.slug ?? ""} onChange={(e) => navigate({ search: { restaurant: e.target.value } })} aria-label="Restaurant de la campagne sur mobile">
          {restaurants.map((r) => <option key={r.id} value={r.slug}>{r.name}{r.city ? ` · ${r.city}` : ""}</option>)}
        </select>
      </label>
      <nav aria-label="Restaurant de la campagne" className="hidden space-y-1 overflow-y-auto rounded-xl border border-border bg-card p-2 lg:sticky lg:top-5 lg:block lg:max-h-[70vh]">
        <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Restaurant</p>
        {restaurants.map((r) => <button key={r.id} type="button" onClick={() => navigate({ search: { restaurant: r.slug } })} aria-pressed={selected?.id === r.id}
          className={`flex min-h-12 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm ${selected?.id === r.id ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
          <Store className="size-4 shrink-0" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.name}</span><span className={`block truncate text-xs ${selected?.id === r.id ? "text-primary-foreground/80" : "text-muted-foreground"}`}>{r.city ?? "—"}</span></span>{selected?.id === r.id && <Check className="size-4" />}
        </button>)}
      </nav>
      {!selected || !data ? <section className="rounded-xl border border-border bg-card p-8 text-sm text-muted-foreground">{selected ? "Chargement du restaurant…" : "Aucun restaurant enregistré."}</section> : <div className="min-w-0 space-y-5">
        <section className="rounded-xl border border-border bg-card p-5">
          <div className="mb-4 flex flex-wrap items-start gap-3"><div className="mr-auto"><p className="text-xs font-semibold uppercase tracking-wide text-primary">Étape 1 · Offre et conditions</p><h2 className="mt-1 text-2xl">{data.name}</h2></div><span className="flex items-center gap-2 rounded-full bg-muted px-3 py-1 text-sm"><Users className="size-4" />{data.customers.length} contact(s) consentant(s)</span></div>
          <CampaignTemplatePicker onApply={applyTemplate} />
          <AutoDiscountsEditor campaign agency value={offers} targets={data.targets} onChange={(next) => setOffers(next.map((o) => ({ ...o, campaignOnly: true, channels: ["web"] })))} />
          <div className="mt-4 flex justify-end border-t border-border pt-4"><Button className="min-h-12 w-full sm:w-auto" disabled={busy} onClick={save}><Save />{busy ? "Enregistrement…" : "Enregistrer les offres"}</Button></div>
        </section>

        {(data.offers.length > 0 || offer) && <section className="space-y-4 rounded-xl border border-border bg-card p-5">
          <div><p className="text-xs font-semibold uppercase tracking-wide text-primary">Étape 2 · Lien et aperçu</p><h2 className="mt-1 text-2xl">Présenter l’avantage, sans friction</h2></div>
          <label className="block text-sm font-medium">Offre utilisée pour cette campagne
            <select className="mt-1 h-12 w-full rounded-md border border-input bg-background px-3" value={selectedOfferId ?? ""} onChange={(e) => setSelectedOfferId(e.target.value)} aria-label="Offre utilisée pour cette campagne">
              {offers.map((o) => <option key={o.id} value={o.id}>{o.name} · {discountLabel(o.kind, o.value)}{o.enabled ? "" : " · inactive"}</option>)}
            </select>
          </label>
          {offer && <>
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3 text-sm"><CreditCard className="size-4 text-primary" /><span>{offer.paymentMethod === "card" ? "Carte bancaire uniquement : la remise suit le choix du paiement, sans bloquer la commande." : "Tous les moyens de paiement sont éligibles."}</span></div>
            <div className="flex items-center gap-2"><code className="min-w-0 flex-1 break-all rounded-md border border-border px-3 py-2 text-xs">{link}</code><Button variant="outline" className="min-h-11" onClick={async () => { await navigator.clipboard.writeText(link); toast.success("Lien de l’offre copié"); }}><Copy />Copier le lien</Button></div>
            <div className="flex justify-end"><SaveTemplateButton key={offer.id} restaurantId={data.id} offer={offer} subject={message.subject} body={message.body} onSaved={() => queryClient.invalidateQueries({ queryKey: templatesKey })} /></div>
            <iframe title="Aperçu de l’e-mail de campagne" sandbox="" className="h-[620px] w-full rounded-xl border border-border bg-white" srcDoc={campaignHtml({
              restaurant: data.name, subject: message.subject, body: message.body, ctaUrl: link, ctaLabel: "Voir le menu et commander", color: data.brand?.accent,
              ...(offer.paymentMethod === "card" ? { paymentNote: `Remise ${discountLabel(offer.kind, offer.value)} appliquée avec le paiement par carte bancaire.` } : {}),
              brand: { logoUrl: data.logo_url, address: data.address, city: data.city, phone: data.phone },
            }).replace("{{params.greeting}}", "Bonjour Alexia,").replace("{{params.unsub}}", "#desabonnement")} />
          </>}
        </section>}

        {offer?.enabled && data.offers.some((o) => o.id === offer.id) ? <section className="rounded-xl border border-border bg-card p-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">Étape 3 · Destinataires et envoi</p>
          <EmailCampaignPanel key={`${data.id}-${offer.id}`} restaurantId={data.id} targets={data.customers} draft={{ offerId: offer.id, subject: message.subject, body: message.body, ctaUrl: link, ctaLabel: "Voir le menu et commander" }} onContentChange={setMessage} />
        </section> : data.offers.length > 0 ? <p role="status" className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">Activez l’offre sélectionnée et enregistrez-la pour préparer son envoi.</p> : null}
        <CampaignStatsTable restaurantId={data.id} />
      </div>}
    </div>
  </main>;
}
