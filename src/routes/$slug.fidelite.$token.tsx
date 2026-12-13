import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { BrandLogo, BrandTheme } from "@/lib/brand";
import { getLoyaltyCard } from "@/lib/loyalty.functions";
import { cardStorageKey } from "@/lib/loyalty";
import { safeLocal } from "@/lib/safe-storage";

const KIND: Record<string, string> = { earn: "Points gagnés", redeem: "Cagnotte utilisée", reverse: "Points retirés", refund_redeem: "Points rendus", expire: "Expiration", adjust: "Ajustement" };

export const Route = createFileRoute("/$slug/fidelite/$token")({
  head: () => ({ meta: [{ title: "Ma carte fidélité" }, { name: "robots", content: "noindex" }, { name: "apple-mobile-web-app-capable", content: "yes" }] }),
  component: CardPage,
});

function CardPage() {
  const { slug, token } = Route.useParams();
  const get = useServerFn(getLoyaltyCard);
  const { data, isLoading } = useQuery({ queryKey: ["loyalty-card", slug, token], queryFn: () => get({ data: { slug, token } }) });
  const [qr, setQr] = useState("");
  useEffect(() => {
    QRCode.toDataURL(`${window.location.origin}/${slug}/fidelite/${token}`, { width: 360, margin: 1 }).then(setQr);
    if (data) safeLocal.set(cardStorageKey(slug), token);
  }, [slug, token, data]);

  if (isLoading) return <main className="min-h-screen p-10 text-center text-muted-foreground">Chargement…</main>;
  if (!data) return <main className="min-h-screen p-10 text-center"><h1 className="text-3xl">Carte introuvable</h1><p className="mt-2 text-muted-foreground">Ce lien n'est plus valide ou le programme de fidélité n'est pas actif.</p></main>;
  const fmt = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
  return (
    <BrandTheme brand={data.restaurant.brand}>
      <main className="mx-auto min-h-screen max-w-md space-y-5 p-5">
        <section className="rounded-3xl bg-primary p-6 text-primary-foreground shadow-lg">
          <div className="flex items-center gap-3">
            <BrandLogo src={data.restaurant.logo} name={data.restaurant.name} className="h-12 w-12 shrink-0 rounded-xl bg-white" />
            <div className="min-w-0"><p className="truncate text-lg font-semibold">{data.restaurant.name}</p><p className="text-sm opacity-80">Carte fidélité{data.name ? ` · ${data.name}` : ""}</p></div>
          </div>
          <p className="mt-6 text-5xl font-bold tabular-nums">{fmt(data.value)}</p>
          <p className="opacity-80">{data.points} points · {data.settings.pointsPerEuro} pt par € dépensé</p>
          {qr && <img src={qr} alt="QR code de ma carte fidélité" className="mx-auto mt-6 h-52 w-52 rounded-2xl bg-white p-2" />}
          <p className="mt-2 text-center text-sm opacity-80">À présenter à la borne ou au comptoir</p>
        </section>
        <p className="rounded-xl border p-3 text-sm text-muted-foreground">Astuce : ajoutez cette page à l'écran d'accueil (Partager → « Sur l'écran d'accueil ») pour retrouver votre carte comme une app. Utilisable dès {data.settings.minPoints} points, avec un paiement par carte bancaire ; les points expirent après {data.settings.expiryMonths} mois sans commande.</p>
        <section>
          <h2 className="mb-2 text-lg font-semibold">Historique</h2>
          {data.history.length === 0 ? <p className="text-muted-foreground">Aucun mouvement pour le moment.</p> : (
            <ul className="divide-y rounded-xl border">
              {data.history.map((h, i) => (
                <li key={i} className="flex justify-between gap-3 p-3"><span>{KIND[h.kind] ?? h.kind}<span className="block text-xs text-muted-foreground">{new Date(h.created_at).toLocaleDateString("fr-FR")}</span></span><span className={h.points > 0 ? "font-semibold text-emerald-600" : "font-semibold"}>{h.points > 0 ? "+" : ""}{h.points}</span></li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </BrandTheme>
  );
}
