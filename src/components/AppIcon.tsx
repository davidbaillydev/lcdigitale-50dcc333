import type { AppKey } from "@/lib/apps-catalog";
import { cn } from "@/lib/utils";

const tile: Record<AppKey, string> = {
  caisse: "bg-(--app-caisse)", cuisine: "bg-(--app-cuisine)", borne: "bg-(--app-borne)", livreur: "bg-(--app-livreur)", display: "bg-(--app-display)",
};

/** Glyphes de la famille LC : trait 2,2, coins arrondis, même grille 32 px. */
function Glyph({ app }: { app: AppKey }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 2.2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  switch (app) {
    case "caisse": return <g {...p}><rect x="6" y="13" width="20" height="12" rx="2.5" /><path d="M10 13V7h12v6M10 17.5h4M18 17.5h4M10 21h12" /></g>;
    case "cuisine": return <g {...p}><path d="M10 25h12M11 25v-6a5 5 0 0 1-1-9.6A5 5 0 0 1 16 6a5 5 0 0 1 6 3.4A5 5 0 0 1 21 19v6" /></g>;
    case "borne": return <g {...p}><rect x="9" y="5" width="14" height="17" rx="2.5" /><path d="M13 27h6M16 22v5M13 10h6M13 14h6" /></g>;
    case "livreur": return <g {...p}><circle cx="9" cy="22" r="3.5" /><circle cx="23" cy="22" r="3.5" /><path d="M12.5 22h7M9 18.5l3-7h5l3 7M17 11.5V8h4" /></g>;
    case "display": return <g {...p}><rect x="5" y="7" width="22" height="14" rx="2.5" /><path d="M12 26h8M16 21v5M10 14h3M16 12v4M20 12h2v4h-2" /></g>;
  }
}

export function AppIcon({ app, className }: { app: AppKey; className?: string }) {
  return (
    <span className={cn("inline-grid size-14 shrink-0 place-items-center rounded-2xl text-(--app-on) shadow-sm", tile[app], className)} aria-hidden="true">
      <svg viewBox="0 0 32 32" className="size-[62%]"><Glyph app={app} /></svg>
    </span>
  );
}
