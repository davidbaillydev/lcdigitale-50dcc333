import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Building2, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { SiteHeader } from "@/components/SiteHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getInvoiceByCode, setInvoiceBuyerByCode } from "@/lib/invoice.functions";
import { effectiveBuyer, type Invoice } from "@/lib/invoice";

export const Route = createFileRoute("/$slug/facture/$code")({
  head: () => ({ meta: [
    { title: "Ma facture" },
    { name: "description", content: "Téléchargez la facture de votre commande." },
    { property: "og:title", content: "Ma facture" },
    { property: "og:description", content: "Téléchargez la facture de votre commande." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
    { name: "robots", content: "noindex" }, { name: "referrer", content: "no-referrer" },
  ] }),
  component: Page,
});

const euro = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const day = (s: string) => new Date(s).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

function Page() {
  const { slug, code } = Route.useParams();
  const load = useServerFn(getInvoiceByCode);
  const key = ["invoice-by-code", slug, code];
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: key, queryFn: () => load({ data: { slug, code } }), retry: 1 });
  return (
    <div className="min-h-screen">
      <SiteHeader hideCart />
      <main className="mx-auto max-w-xl space-y-6 px-4 py-8">
        <h1 className="font-display text-5xl">Ma facture</h1>
        {isLoading && <p role="status" className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Recherche de votre facture…</p>}
        {isError && (
          <div role="alert" className="space-y-3 rounded-xl border border-border bg-card p-5">
            <p>La facture n'a pas pu être chargée. Vérifiez votre connexion.</p>
            <Button className="min-h-12" onClick={() => refetch()}>Réessayer</Button>
          </div>
        )}
        {data && data.state !== "ready" && (
          <div role="status" className="space-y-3 rounded-xl border border-border bg-card p-5">
            <p className="font-semibold">{data.state === "waiting" ? "Facture bientôt disponible" : "Facture indisponible"}</p>
            <p className="text-sm text-muted-foreground">{data.message}</p>
            {data.state === "waiting" && <Button variant="secondary" className="min-h-12" onClick={() => refetch()}>Actualiser</Button>}
          </div>
        )}
        {data?.state === "ready" && <Ready invoice={data.invoice} editable={data.buyerEditable} slug={slug} code={code} queryKey={key} />}
        <p className="text-sm text-muted-foreground"><Link to="/$slug" params={{ slug }} className="underline">Retour à la carte</Link></p>
      </main>
    </div>
  );
}

const EMPTY = { company: "", siren: "", vatNumber: "", address: "", postalCode: "", city: "" };

function Ready({ invoice, editable, slug, code, queryKey }: { invoice: Invoice; editable: boolean; slug: string; code: string; queryKey: string[] }) {
  const qc = useQueryClient();
  const save = useServerFn(setInvoiceBuyerByCode);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState(EMPTY);
  const buyer = effectiveBuyer(invoice);
  const download = async () => {
    setBusy(true);
    try { const { downloadInvoice } = await import("@/lib/invoice"); await downloadInvoice(invoice); }
    catch { toast.error("Téléchargement impossible, réessayez."); }
    finally { setBusy(false); }
  };
  const company = useMutation({
    mutationFn: () => save({ data: { slug, code, buyer: { ...f, vatNumber: f.vatNumber.replace(/\s/g, "").toUpperCase() } } }),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey }); setOpen(false); toast.success("Société ajoutée à votre facture"); },
    onError: (e) => toast.error(e instanceof Error && !e.message.startsWith("[") ? e.message : "Vérifiez les informations saisies (SIREN : 9 chiffres, code postal : 5 chiffres)."),
  });
  const field = (id: keyof typeof EMPTY, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`b2b-${id}`}>{label}</Label>
      <Input id={`b2b-${id}`} className="min-h-12" value={f[id]} onChange={(e) => setF({ ...f, [id]: e.target.value })} {...props} />
    </div>
  );
  return (
    <>
      <section className="space-y-4 rounded-xl border border-border bg-card p-5">
        <div>
          <p className="text-sm text-muted-foreground">{invoice.data.seller.tradeName}</p>
          <p className="text-xl font-semibold">Facture n° {invoice.number}</p>
        </div>
        <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Commande</dt><dd className="text-right font-medium">n° {invoice.data.orderNumber} du {day(invoice.data.orderDate)}</dd>
          <dt className="text-muted-foreground">Règlement</dt><dd className="text-right font-medium">{invoice.data.paymentLabel ?? invoice.data.paymentMethod}{invoice.data.paid ? " · payée" : ""}</dd>
          <dt className="text-muted-foreground">Facturée à</dt><dd className="min-w-0 text-right font-medium break-words">{buyer.name}{buyer.siren ? ` · SIREN ${buyer.siren}` : ""}</dd>
          <dt className="text-muted-foreground">Total TTC</dt><dd className="text-right text-lg font-bold">{euro(invoice.data.totalTTC)}</dd>
        </dl>
        <Button className="min-h-12 w-full" onClick={download} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Download />}Télécharger la facture (PDF)</Button>
      </section>
      {editable && (
        <section className="space-y-4 rounded-xl border border-border bg-card p-5">
          <div className="flex items-start gap-3">
            <Building2 className="mt-0.5 h-5 w-5 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-semibold">Facture au nom d'une société</h2>
              <p className="text-sm text-muted-foreground">Pour une note de frais, ajoutez la raison sociale et le SIREN avant de télécharger.</p>
            </div>
          </div>
          {!open ? <Button variant="secondary" className="min-h-12 w-full" onClick={() => setOpen(true)}>Ajouter ma société</Button> : (
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); company.mutate(); }}>
              {field("company", "Raison sociale", { required: true, minLength: 2, maxLength: 120, autoComplete: "organization" })}
              <div className="grid gap-4 sm:grid-cols-2">
                {field("siren", "SIREN (9 chiffres)", { required: true, inputMode: "numeric", pattern: "[0-9]{9}", maxLength: 9 })}
                {field("vatNumber", "N° de TVA (facultatif)", { maxLength: 15, placeholder: "FR12345678901" })}
              </div>
              {field("address", "Adresse", { required: true, minLength: 3, maxLength: 200, autoComplete: "street-address" })}
              <div className="grid gap-4 sm:grid-cols-[8rem_minmax(0,1fr)]">
                {field("postalCode", "Code postal", { required: true, inputMode: "numeric", pattern: "[0-9]{5}", maxLength: 5, autoComplete: "postal-code" })}
                {field("city", "Ville", { required: true, maxLength: 80, autoComplete: "address-level2" })}
              </div>
              <p className="text-xs text-muted-foreground">Vérifiez bien : ces informations sont enregistrées une seule fois. Pour une correction ensuite, contactez le restaurant.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" className="min-h-12" disabled={company.isPending}>{company.isPending && <Loader2 className="animate-spin" />}Enregistrer sur ma facture</Button>
                <Button type="button" variant="ghost" className="min-h-12" onClick={() => setOpen(false)}>Annuler</Button>
              </div>
            </form>
          )}
        </section>
      )}
    </>
  );
}
