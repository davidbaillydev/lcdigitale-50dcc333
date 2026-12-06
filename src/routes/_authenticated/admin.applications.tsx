import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Loader2, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Crumbs } from "@/components/Crumbs";
import { AppIcon } from "@/components/AppIcon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ThemeToggle } from "@/lib/theme";
import { supabase } from "@/integrations/supabase/client";
import { APPS, formatSize, type AppKey } from "@/lib/apps-catalog";
import { createAppUploadUrl, deleteAppRelease, listAppReleases, saveAppRelease, setRestaurantApp } from "@/lib/apps.functions";

const options = queryOptions({ queryKey: ["agency-app-releases"], queryFn: () => listAppReleases() });

export const Route = createFileRoute("/_authenticated/admin/applications")({
  head: () => ({ meta: [
    { title: "Applications Android — LC Digitale" },
    { name: "description", content: "Dépôt des versions APK et activation des applications par restaurant." },
    { property: "og:title", content: "Applications — LC Digitale" },
    { property: "og:description", content: "Versions des apps LC et activation restaurant par restaurant." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" },
  ] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(options),
  errorComponent: ({ error }) => <main className="p-6" role="alert">Chargement impossible : {error instanceof Error ? error.message : "réessayez."}</main>,
  notFoundComponent: () => <main className="p-6">Page introuvable.</main>,
  component: Page,
});

function UploadForm({ appKey, onDone }: { appKey: AppKey; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [version, setVersion] = useState("");
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const getUrl = useServerFn(createAppUploadUrl), save = useServerFn(saveAppRelease);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !file.name.toLowerCase().endsWith(".apk")) { toast.error("Choisissez un fichier .apk"); return; }
    if (!version.trim()) { toast.error("Indiquez le numéro de version"); return; }
    setBusy(true);
    try {
      const { path, token } = await getUrl({ data: { appKey } });
      const { error } = await supabase.storage.from("app-releases").uploadToSignedUrl(path, token, file, { contentType: "application/vnd.android.package-archive" });
      if (error) throw new Error("Envoi du fichier impossible");
      await save({ data: { appKey, version: version.trim(), notes, storagePath: path, sizeBytes: file.size } });
      toast.success("Version publiée"); setFile(null); setVersion(""); setNotes(""); onDone();
    } catch (err) { toast.error(err instanceof Error ? err.message : "Publication impossible"); }
    finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="grid gap-3 border-t border-border pt-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_140px]">
        <div className="grid gap-1.5"><Label htmlFor={`f-${appKey}`}>Fichier APK</Label><Input id={`f-${appKey}`} type="file" accept=".apk" className="min-h-12" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
        <div className="grid gap-1.5"><Label htmlFor={`v-${appKey}`}>Version</Label><Input id={`v-${appKey}`} placeholder="1.0.0" className="min-h-12" value={version} onChange={(e) => setVersion(e.target.value)} /></div>
      </div>
      <div className="grid gap-1.5"><Label htmlFor={`n-${appKey}`}>Nouveautés (visibles par le restaurant)</Label><Textarea id={`n-${appKey}`} rows={2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
      <Button type="submit" disabled={busy} className="min-h-12 justify-self-start">{busy ? <Loader2 className="animate-spin" /> : <Upload />}Publier cette version</Button>
    </form>
  );
}

function Page() {
  const { data } = useSuspenseQuery(options);
  const qc = useQueryClient();
  const refresh = () => void qc.invalidateQueries({ queryKey: ["agency-app-releases"] });
  const remove = useServerFn(deleteAppRelease), toggle = useServerFn(setRestaurantApp);
  const [pending, setPending] = useState<string | null>(null);
  const onToggle = async (restaurantId: string, appKey: AppKey, enabled: boolean) => {
    setPending(`${restaurantId}:${appKey}`);
    try { await toggle({ data: { restaurantId, appKey, enabled } }); refresh(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Modification impossible"); }
    finally { setPending(null); }
  };
  const onDelete = async (id: string) => {
    if (!window.confirm("Retirer cette version ? Les restaurants ne pourront plus la télécharger.")) return;
    try { await remove({ data: { id } }); toast.success("Version retirée"); refresh(); } catch (e) { toast.error(e instanceof Error ? e.message : "Suppression impossible"); }
  };
  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-6">
      <div className="flex items-center gap-3"><Crumbs page="Applications" /><span className="mr-auto" /><ThemeToggle /></div>
      <header className="space-y-2">
        <h1 className="font-display text-3xl font-semibold">Applications</h1>
        <p className="max-w-2xl text-muted-foreground">Déposez chaque version des apps Android, puis activez-les restaurant par restaurant. Le restaurant les retrouve dans son onglet « Applications ».</p>
      </header>
      <section aria-labelledby="versions" className="space-y-4">
        <h2 id="versions" className="font-display text-xl font-semibold">Versions</h2>
        <ul className="grid gap-4 lg:grid-cols-2">
          {APPS.map((app) => {
            const versions = data.releases.filter((r) => r.appKey === app.key);
            return (
              <li key={app.key} className="space-y-4 rounded-2xl border border-border bg-card p-5">
                <div className="flex items-start gap-4"><AppIcon app={app.key} /><div className="min-w-0"><h3 className="font-display text-lg font-semibold">{app.name}</h3><p className="text-sm text-muted-foreground">{app.tagline}</p>{!app.native && <p className="mt-1 text-xs text-muted-foreground">Version Android à produire : en attendant, web uniquement.</p>}</div></div>
                {versions.length === 0 ? <p className="text-sm text-muted-foreground">Aucune version déposée.</p> : (
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {versions.map((v, i) => (
                      <li key={v.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-3 text-sm">
                        <span className="min-w-0"><span className="font-medium">v{v.version}</span>{i === 0 && <span className="ml-2 rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary">Actuelle</span>}<span className="block truncate text-muted-foreground">{new Date(v.createdAt).toLocaleDateString("fr-FR")} · {formatSize(v.sizeBytes)}</span></span>
                        <Button variant="ghost" size="icon" className="size-11" aria-label={`Retirer la version ${v.version}`} onClick={() => void onDelete(v.id)}><Trash2 /></Button>
                      </li>
                    ))}
                  </ul>
                )}
                <UploadForm appKey={app.key} onDone={refresh} />
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-labelledby="activation" className="space-y-4">
        <h2 id="activation" className="font-display text-xl font-semibold">Activation par restaurant</h2>
        <div className="overflow-x-auto rounded-2xl border border-border bg-card">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b border-border text-left"><th className="p-3 font-medium">Restaurant</th>{APPS.map((a) => <th key={a.key} className="p-3 text-center font-medium"><span className="inline-flex flex-col items-center gap-1"><AppIcon app={a.key} className="size-8 rounded-lg" />{a.name.replace("LC ", "")}</span></th>)}</tr></thead>
            <tbody>
              {data.restaurants.map((r) => (
                <tr key={r.id} className="border-b border-border last:border-0">
                  <td className="p-3 font-medium">{r.name}</td>
                  {APPS.map((a) => <td key={a.key} className="p-3 text-center"><Switch aria-label={`${a.name} pour ${r.name}`} checked={r.apps.includes(a.key)} disabled={pending === `${r.id}:${a.key}`} onCheckedChange={(v) => void onToggle(r.id, a.key, v)} /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
