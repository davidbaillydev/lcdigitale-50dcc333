import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { MonitorOff } from "lucide-react";
import { BrandTheme, BrandLogo } from "@/lib/brand";
import { getDisplayBoard } from "@/lib/display.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/$slug/display")({
  validateSearch: (s: Record<string, unknown>): { ecran?: string } =>
    typeof s["ecran"] === "string" && s["ecran"].length <= 100 ? { ecran: s["ecran"] } : {},
  head: () => ({ meta: [{ title: "Suivi des commandes — LC Display" }, { name: "robots", content: "noindex" }] }),
  component: DisplayPage,
});

function useVisible() {
  const [v, setV] = useState(true);
  useEffect(() => { const f = () => setV(document.visibilityState === "visible"); document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, []);
  return v;
}

function DisplayPage() {
  const { slug } = Route.useParams();
  const { ecran } = Route.useSearch();
  const fetchBoard = useServerFn(getDisplayBoard);
  const visible = useVisible();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["display-board", slug, ecran],
    queryFn: () => fetchBoard({ data: { slug, token: ecran! } }),
    enabled: !!ecran && ecran.length >= 10,
    refetchInterval: visible ? 10_000 : false,
  });

  // Anti-veille de l'écran.
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    const req = () => { if (document.visibilityState === "visible") nav.wakeLock?.request("screen").then((l) => { lock = l; }).catch(() => {}); };
    req(); document.addEventListener("visibilitychange", req);
    return () => { document.removeEventListener("visibilitychange", req); lock?.release().catch(() => {}); };
  }, []);

  // Carillon discret quand une nouvelle commande devient prête.
  const seen = useRef<Set<number> | null>(null);
  const [flash, setFlash] = useState<number[]>([]);
  useEffect(() => {
    if (!data?.available) return;
    const ready = data.orders.filter((o) => o.status === "ready").map((o) => o.order_number);
    if (seen.current) {
      const fresh = ready.filter((n) => !seen.current!.has(n));
      if (fresh.length) {
        setFlash(fresh); setTimeout(() => setFlash([]), 6000);
        try { const ctx = new AudioContext(); const o = ctx.createOscillator(); const g = ctx.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.15, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8); o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.8); } catch { /* son bloqué */ }
      }
    }
    seen.current = new Set(ready);
  }, [data]);

  if (error) {
    return <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-neutral-950 p-10 text-center text-white">
      <MonitorOff className="h-14 w-14 opacity-60" />
      <h1 className="text-4xl font-semibold">Suivi temporairement indisponible</h1>
      <p role="alert" className="max-w-md opacity-70">Impossible de charger les commandes. Vérifiez la connexion puis réessayez.</p>
      <button className="rounded-lg bg-white/10 px-5 py-3" onClick={() => void refetch()}>Réessayer</button>
    </main>;
  }
  if (!ecran || (!isLoading && !data?.available)) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 bg-neutral-950 p-10 text-center text-white">
        <MonitorOff className="h-14 w-14 opacity-60" />
        <h1 className="text-4xl font-semibold">Écran indisponible</h1>
        <p className="max-w-md opacity-70">Cet écran de suivi n'est pas activé ou son lien a été révoqué.</p>
      </main>
    );
  }
  if (!data?.available) return <main className="min-h-screen bg-neutral-950" />;

  const dark = data.theme !== "light";
  const preparing = data.orders.filter((o) => o.status === "preparing");
  const ready = data.orders.filter((o) => o.status === "ready");
  return (
    <BrandTheme brand={data.brand}>
      <main className={cn("flex h-screen flex-col overflow-hidden", dark ? "bg-neutral-950 text-white" : "bg-neutral-50 text-neutral-900")}>
        <header className="flex items-center gap-4 border-b border-current/10 px-8 py-4">
          <BrandLogo src={data.logo} name={data.name} className="h-14 w-14 shrink-0" />
          <h1 className="min-w-0 truncate text-3xl font-semibold">{data.name}</h1>
          <span className="ml-auto shrink-0 text-lg opacity-60">Suivi des commandes</span>
        </header>
        <div className="grid min-h-0 flex-1 grid-cols-2">
          <Column title="En préparation" orders={preparing.map((o) => o.order_number)} dark={dark} />
          <Column title="Prête — à retirer" orders={ready.map((o) => o.order_number)} dark={dark} ready flash={flash} />
        </div>
        {data.promo && <footer className="bg-[var(--brand-primary,#c8102e)] px-8 py-3 text-center text-xl font-medium text-white">{data.promo}</footer>}
      </main>
    </BrandTheme>
  );
}

function Column({ title, orders, dark, ready, flash = [] }: { title: string; orders: number[]; dark: boolean; ready?: boolean; flash?: number[] }) {
  return (
    <section className={cn("flex min-h-0 flex-col p-6", ready && (dark ? "bg-emerald-950/40" : "bg-emerald-50"))}>
      <h2 className={cn("mb-4 text-center text-3xl font-bold uppercase tracking-wide", ready ? "text-emerald-500" : "opacity-80")}>{title}</h2>
      {orders.length === 0 ? <p className="mt-10 text-center text-xl opacity-40">—</p> : (
        <ul className="grid content-start gap-4 overflow-hidden [grid-template-columns:repeat(auto-fill,minmax(9rem,1fr))]">
          {orders.map((n) => (
            <li key={n} className={cn("rounded-2xl py-5 text-center text-6xl font-bold tabular-nums", ready ? "bg-emerald-600 text-white" : dark ? "bg-white/10" : "bg-white shadow-sm", flash.includes(n) && "animate-pulse ring-4 ring-emerald-300")}>{n}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
