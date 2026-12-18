import { createFileRoute, Link, getRouteApi } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Loader2, MailCheck } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { LegalFooter } from "@/components/LegalFooter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestInvoiceLink } from "@/lib/invoice.functions";

export const Route = createFileRoute("/$slug/facture/")({
  head: () => ({ meta: [
    { title: "Retrouver ma facture" },
    { name: "description", content: "Recevez le lien de votre facture par e-mail avec votre adresse et votre numéro de commande." },
    { property: "og:title", content: "Retrouver ma facture" },
    { property: "og:description", content: "Votre facture en quelques secondes, sans contacter le restaurant." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: Page,
});

const slugRoute = getRouteApi("/$slug");

function Page() {
  const { restaurant } = slugRoute.useLoaderData();
  const request = useServerFn(requestInvoiceLink);
  const [email, setEmail] = useState("");
  const [number, setNumber] = useState("");
  const [trap, setTrap] = useState("");
  const send = useMutation({ mutationFn: () => request({ data: { slug: restaurant.slug, email, orderNumber: Number(number), website: trap } }) });
  return (
    <div className="min-h-screen">
      <SiteHeader hideCart />
      <main className="mx-auto max-w-xl space-y-6 px-4 py-8">
        <Link to="/$slug" params={{ slug: restaurant.slug }} className="text-sm underline">← Retour à la carte</Link>
        <header className="space-y-2">
          <h1 className="font-display text-5xl">Retrouver ma facture</h1>
          <p className="text-muted-foreground">Indiquez l'adresse e-mail utilisée pour commander chez {restaurant.name} et le numéro de la commande. Le lien de la facture vous est envoyé à cette adresse.</p>
        </header>
        {send.isSuccess ? (
          <div role="status" className="space-y-3 rounded-xl border border-border bg-card p-5">
            <p className="flex items-center gap-2 font-semibold"><MailCheck className="h-5 w-5 shrink-0" />Demande enregistrée</p>
            <p className="text-sm text-muted-foreground">Si une commande réglée correspond à ces informations, le lien de la facture arrive dans quelques minutes à {email}. Pensez à vérifier les courriers indésirables.</p>
            <Button variant="secondary" className="min-h-12" onClick={() => send.reset()}>Faire une autre demande</Button>
          </div>
        ) : (
          <form className="space-y-4 rounded-xl border border-border bg-card p-5" onSubmit={(e) => { e.preventDefault(); send.mutate(); }}>
            <div className="space-y-1.5">
              <Label htmlFor="invoice-email">Adresse e-mail de la commande</Label>
              <Input id="invoice-email" type="email" autoComplete="email" inputMode="email" required maxLength={255} className="min-h-12" value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="invoice-number">Numéro de commande</Label>
              <Input id="invoice-number" inputMode="numeric" pattern="[0-9]{1,8}" required className="min-h-12" value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, "").slice(0, 8))} aria-describedby="invoice-number-help" />
              <p id="invoice-number-help" className="text-xs text-muted-foreground">Il figure sur votre e-mail de confirmation et sur votre ticket.</p>
            </div>
            <div aria-hidden="true" className="hidden">
              <label>Site web<input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label>
            </div>
            {send.isError && <p role="alert" className="text-sm text-destructive">La demande n'a pas pu être envoyée. Vérifiez votre connexion et réessayez.</p>}
            <Button type="submit" className="min-h-12 w-full" disabled={send.isPending || !email || !number}>
              {send.isPending && <Loader2 className="animate-spin" />}Recevoir ma facture par e-mail
            </Button>
          </form>
        )}
        <p className="text-sm text-muted-foreground">Commande passée sur la borne ou en caisse ? Scannez le QR code « Ma facture » imprimé en bas de votre ticket.</p>
        <LegalFooter slug={restaurant.slug} />
      </main>
    </div>
  );
}
