import { Link } from "@tanstack/react-router";
import { AppIcon } from "@/components/AppIcon";
import { appMeta, type AppKey } from "@/lib/apps-catalog";
import {
  APP_LEGAL_TITLES,
  APP_LEGAL_UPDATED,
  appPackage,
  buildAppLegal,
  type AppLegalKey,
} from "@/lib/legal-apps";
import { ThemeToggle } from "@/lib/theme";

/** En-tête SEO commun aux pages légales des applications. */
export const appLegalHead = (doc: AppLegalKey) =>
  (ctx: { loaderData?: { app?: AppKey } | undefined }) => {
    const app = ctx.loaderData?.app;
    const name = app ? appMeta(app).name : "LC Digitale";
    const title = `${APP_LEGAL_TITLES[doc]} — ${name} · LC Digitale`;
    const desc =
      doc === "confidentialite"
        ? `${APP_LEGAL_TITLES[doc]} de ${name} : données traitées, durées de conservation et droits des personnes concernées.`
        : `${APP_LEGAL_TITLES[doc]} de ${name} : accès, usage, matériel et responsabilités de l'établissement.`;
    return {
      meta: [
        { title },
        { name: "description", content: desc },
        { property: "og:title", content: title },
        { property: "og:description", content: desc },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: "LC Digitale" },
        { name: "twitter:card", content: "summary" },
      ],
    };
  };

export function AppLegalPage({ app, doc }: { app: AppKey; doc: AppLegalKey }) {
  const meta = appMeta(app);
  const sections = buildAppLegal(app, doc);
  const other: AppLegalKey = doc === "confidentialite" ? "conditions" : "confidentialite";
  const pkg = appPackage(app);

  return (
    <div className="admin-workspace min-h-screen bg-background text-foreground">
      <header className="border-b border-border">
        <div className="workspace-inner flex min-h-20 items-center justify-between gap-4 py-4">
          <Link to="/" className="font-display text-xl font-bold text-primary">
            LC Digitale<span aria-hidden="true">.</span>
          </Link>
          <ThemeToggle />
        </div>
      </header>

      <div className="text-(--app-on)" style={{ background: `var(--app-${app})` }}>
        <div className="workspace-inner py-10 sm:py-14">
          <div className="flex items-start gap-4 sm:gap-6">
            <span className="shrink-0 rounded-2xl bg-card p-2 shadow-sm sm:p-3">
              <AppIcon app={app} className="size-14 sm:size-16" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold opacity-80">LC Digitale / Applications</p>
              <h1 className="font-display mt-2 text-3xl leading-tight sm:text-5xl">
                {meta.name} — {APP_LEGAL_TITLES[doc]}
              </h1>
              <p className="mt-3 max-w-prose border-t border-white/25 pt-3 text-sm opacity-90">
                {meta.tagline}
                {pkg ? ` Identifiant ${pkg}.` : ""} Version du {APP_LEGAL_UPDATED}.
              </p>
            </div>
          </div>
        </div>
      </div>

      <main className="workspace-inner grid gap-x-12 gap-y-8 pb-16 pt-10 lg:grid-cols-[16rem_minmax(0,1fr)]">
        <nav aria-label="Sommaire" className="lg:sticky lg:top-6 lg:self-start">
          <p className="font-display text-sm font-semibold text-primary">Sommaire</p>
          <ol className="mt-3 grid gap-2 border-t border-border pt-3 text-sm">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="flex gap-2 rounded-md px-2 py-1.5 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-ring">
                  <span className="tabular-nums opacity-60">{String(i + 1).padStart(2, "0")}</span>
                  <span className="min-w-0">{s.title}</span>
                </a>
              </li>
            ))}
          </ol>
          <div className="mt-6 grid gap-2 border-t border-border pt-4 text-sm">
            {other === "conditions" ? (
              <Link
                to="/applications/$app/conditions"
                params={{ app }}
                className="min-h-11 rounded-md border border-border px-3 py-2 text-center font-medium text-primary transition-colors hover:bg-accent"
              >
                {APP_LEGAL_TITLES[other]}
              </Link>
            ) : (
              <Link
                to="/applications/$app/confidentialite"
                params={{ app }}
                className="min-h-11 rounded-md border border-border px-3 py-2 text-center font-medium text-primary transition-colors hover:bg-accent"
              >
                {APP_LEGAL_TITLES[other]}
              </Link>
            )}
            <a
              href="mailto:contact@lcdigitale.fr"
              className="min-h-11 rounded-md border border-border px-3 py-2 text-center font-medium text-foreground transition-colors hover:bg-accent"
            >
              Écrire à l'agence
            </a>
          </div>
        </nav>

        <div className="min-w-0 space-y-10">
          {sections.map((s) => (
            <section key={s.id} id={s.id} className="scroll-mt-6 space-y-3">
              <h2 className="font-display text-2xl font-semibold sm:text-3xl">{s.title}</h2>
              {s.body.map((p) => (
                <p key={p} className="max-w-prose leading-relaxed text-muted-foreground">
                  {p}
                </p>
              ))}
            </section>
          ))}

          <footer className="border-t border-border pt-6 text-sm text-muted-foreground">
            <p>
              {APP_LEGAL_TITLES[doc]} de {meta.name} — dernière mise à jour le {APP_LEGAL_UPDATED}.
            </p>
            <p className="mt-1">
              LC Digitale, BAILLY DAVID entreprise individuelle, 53 rue Xavier Montrouzier, 34070 Montpellier —{" "}
              <a href="mailto:contact@lcdigitale.fr" className="underline">
                contact@lcdigitale.fr
              </a>
              .
            </p>
          </footer>
        </div>
      </main>
    </div>
  );
}
