import { RestaurantGuard, RestaurantNav } from "@/components/RestaurantGuard";
import { Crumbs } from "@/components/Crumbs";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Copy, KeyRound, Link2 } from "lucide-react";
import { useStaff } from "@/hooks/use-staff";
import { getActivationLink, getLoginCode, inviteMember, listStaff, setStaffRole, setStaffNotificationRoles } from "@/lib/staff.functions";
import { defaultModes, notificationRoleLabels, orderModeLabels, type NotificationRole, type OrderMode } from "@/lib/order-notification-roles";
import { Checkbox } from "@/components/ui/checkbox";
import { hasKitchenPin, setKitchenPin } from "@/lib/kitchen-pin.functions";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ThemeToggle } from "@/lib/theme";

export const Route = createFileRoute("/_authenticated/espace/$slug/equipe")({
  head: () => ({
    meta: [
      { title: "Équipe du restaurant — LC Digitale" },
      { name: "description", content: "Gestion des accès de l'équipe d'un restaurant." },
      { property: "og:title", content: "Équipe du restaurant — LC Digitale" },
      { property: "og:description", content: "Gestion des accès." },
      { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: () => <RestaurantGuard level="agency"><Team /></RestaurantGuard>,
});

function Team() {
  const { slug } = Route.useParams();
  const { loading, restaurants } = useStaff();
  const restaurant = restaurants.find((r) => r.slug === slug);
  const canManage = restaurant?.role === "agency";
  const list = useServerFn(listStaff);
  const setRole = useServerFn(setStaffRole);
  const setNotifications = useServerFn(setStaffNotificationRoles);
  const [savingNotifications, setSavingNotifications] = useState<string | null>(null);
  const qc = useQueryClient();
  const rid = restaurant?.id ?? "";
  const { data } = useQuery({ queryKey: ["staff", rid], queryFn: () => list({ data: { restaurantId: rid } }), enabled: canManage });

  const invite = useServerFn(inviteMember);
  const [email, setEmail] = useState("");
  const [role, setRoleSel] = useState<"kitchen" | "cashier" | "manager">("kitchen");
  const [busy, setBusy] = useState(false);
  const linkFn = useServerFn(getActivationLink);
  const [link, setLink] = useState<{ email: string; link: string } | null>(null);
  const codeFn = useServerFn(getLoginCode);
  const [code, setCode] = useState<{ email: string; code: string } | null>(null);
  const makeCode = async (userId: string) => {
    try { setCode(await codeFn({ data: { restaurantId: rid, userId } })); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };
  const pinCheck = useServerFn(hasKitchenPin);
  const pinSave = useServerFn(setKitchenPin);
  const { data: pinState, refetch: refetchPin } = useQuery({ queryKey: ["pin", rid], queryFn: () => pinCheck({ data: { restaurantId: rid } }), enabled: canManage });
  const [pin, setPin] = useState("");
  if (loading) return null;
  if (!canManage) return <p className="p-10 text-center">Gestion de l'équipe réservée à l'agence LC Digitale. <Link to="/espace" className="underline">Retour</Link></p>;

  const sendInvite = async () => {
    setBusy(true);
    try {
      const r = await invite({ data: { restaurantId: rid, email, role, origin: window.location.origin } });
      toast.success(r.invited ? "Invitation envoyée par email avec le lien d'activation" : "Compte existant rattaché au restaurant");
      setEmail(""); qc.invalidateQueries({ queryKey: ["staff", rid] });
    } catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); } finally { setBusy(false); }
  };

  const toggle = async (userId: string, role: "kitchen" | "cashier" | "manager", grant: boolean) => {
    try { await setRole({ data: { restaurantId: rid, userId, role, grant } }); qc.invalidateQueries({ queryKey: ["staff", rid] }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  const saveNotify = async (userId: string, roles: NotificationRole[], modes: OrderMode[]) => {
    setSavingNotifications(userId);
    try { await setNotifications({ data: { restaurantId: rid, userId, roles, modes } }); await qc.invalidateQueries({ queryKey: ["staff", rid] }); toast.success("Destinataires enregistrés"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
    finally { setSavingNotifications(null); }
  };
  const rolesOf = (u: { roles: string[]; notificationRoles: string[] }) => u.notificationRoles.filter((r): r is NotificationRole => r in notificationRoleLabels);
  const modesOf = (u: { roles: string[]; notificationRoles: string[]; notificationModes: string[] | null }) =>
    (u.notificationModes ?? defaultModes([...u.notificationRoles, ...(u.roles.includes("manager") ? ["responsable"] : [])])).filter((m): m is OrderMode => m in orderModeLabels);
  const toggleNotification = (u: { id: string; roles: string[]; notificationRoles: string[]; notificationModes: string[] | null }, role: NotificationRole, grant: boolean) => {
    const roles = grant ? [...new Set([...rolesOf(u), role])] : rolesOf(u).filter((r) => r !== role);
    void saveNotify(u.id, roles, u.notificationModes ? modesOf(u) : defaultModes(roles));
  };
  const toggleMode = (u: { id: string; roles: string[]; notificationRoles: string[]; notificationModes: string[] | null }, mode: OrderMode, on: boolean) => {
    const modes = on ? [...new Set([...modesOf(u), mode])] : modesOf(u).filter((m) => m !== mode);
    void saveNotify(u.id, rolesOf(u), modes);
  };

  const copyLink = async (userId: string) => {
    if (!confirm("Créer un nouveau lien d'activation ? Le lien envoyé précédemment par email ne fonctionnera plus.")) return;
    try { const r = await linkFn({ data: { restaurantId: rid, userId, origin: window.location.origin } }); setLink(r); await navigator.clipboard?.writeText(r.link).catch(() => {}); toast.success("Lien copié"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };
  const savePin = async (p: string | null) => {
    try { await pinSave({ data: { restaurantId: rid, pin: p } }); setPin(""); refetchPin(); toast.success(p ? "Code PIN cuisine enregistré" : "Code PIN supprimé"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Erreur"); }
  };

  return (
    <div className="mx-auto max-w-2xl p-6">
      <div className="flex items-center justify-between"><Crumbs slug={slug} page="Équipe" /><ThemeToggle /></div>
      <RestaurantNav slug={slug} className="print:hidden" />
      <h1 className="mt-4 text-5xl">Équipe · {restaurant?.name}</h1>
      <p className="text-sm text-muted-foreground">Invitez vos gérants, caissiers et équipe cuisine par email. Le caissier encaisse dans une caisse ouverte et réimprime ses tickets, sans réglages, remise manuelle ni clôture.</p>
      <div className="mt-4 flex flex-wrap gap-2 rounded-xl border border-border bg-card p-4">
        <Input type="email" placeholder="email@exemple.fr" value={email} onChange={(e) => setEmail(e.target.value)} className="min-w-56 flex-1" aria-label="Email à inviter" />
        <select value={role} onChange={(e) => setRoleSel(e.target.value as "kitchen" | "cashier" | "manager")} className="h-9 rounded-md border border-input bg-background px-2" aria-label="Rôle">
          <option value="kitchen">Cuisine</option><option value="cashier">Caissier — encaissement uniquement</option><option value="manager">Gérant</option>
        </select>
        <Button onClick={sendInvite} disabled={busy || !email.includes("@")}>{busy ? "Envoi…" : "Inviter"}</Button>
      </div>
      <ul className="mt-6 divide-y divide-border rounded-xl border border-border bg-card">
        {data?.length === 0 && <li className="p-4 text-sm text-muted-foreground">Aucun membre pour le moment.</li>}
        {data?.map((u) => (
          <li key={u.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4 sm:flex sm:flex-wrap">
            <span className="col-span-2 min-w-0 break-words font-medium sm:mr-auto">{u.email}</span>
            <label className="flex items-center gap-2 text-sm">Cuisine <Switch checked={u.roles.includes("kitchen")} onCheckedChange={(v) => toggle(u.id, "kitchen", v)} /></label>
            <label className="flex items-center gap-2 text-sm">Caissier <Switch checked={u.roles.includes("cashier")} onCheckedChange={(v) => toggle(u.id, "cashier", v)} /></label>
            <Button size="sm" variant="ghost" onClick={() => copyLink(u.id)} title="Lien d'activation à partager (SMS, WhatsApp…)"><Link2 /> Lien</Button>
            <Button size="sm" variant="ghost" onClick={() => makeCode(u.id)} title="Code de connexion à usage unique"><KeyRound /> Code</Button>
            <label className="flex items-center gap-2 text-sm">Gérant <Switch checked={u.roles.includes("manager")} onCheckedChange={(v) => toggle(u.id, "manager", v)} /></label>
            <div className="col-span-2 grid w-full gap-3 border-t border-border pt-3 sm:grid-cols-3">
              {(Object.entries(notificationRoleLabels) as [NotificationRole, string][]).map(([role, label]) => (
                <label key={role} className="flex min-h-11 items-center justify-between gap-2 text-sm">{label}<Switch aria-label={`${label} — ${u.email}`} disabled={savingNotifications === u.id} checked={u.notificationRoles.includes(role)} onCheckedChange={(v) => toggleNotification(u, role, v)} /></label>
              ))}
            </div>
            <fieldset className="col-span-2 w-full">
              <legend className="mb-1 text-xs text-muted-foreground">Reçoit les e-mails des commandes :</legend>
              <div className="flex flex-wrap gap-x-5 gap-y-1">
                {(Object.entries(orderModeLabels) as [OrderMode, string][]).map(([mode, label]) => (
                  <label key={mode} className="flex min-h-11 items-center gap-2 text-sm"><Checkbox aria-label={`${label} — ${u.email}`} disabled={savingNotifications === u.id} checked={modesOf(u).includes(mode)} onCheckedChange={(v) => toggleMode(u, mode, v === true)} />{label}</label>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ul>
      {code && <div className="mt-4 rounded-xl border border-primary bg-primary/5 p-4">
        <p className="text-sm">Code de connexion pour <strong>{code.email}</strong> (usage unique, valable environ 1 h) :</p>
        <p className="mt-2 font-mono text-4xl tracking-[0.3em]">{code.code}</p>
        <p className="mt-2 text-sm text-muted-foreground">Le restaurateur va sur la page de connexion, choisit « Se connecter avec un code », saisit son email puis ce code.</p>
        <Button size="sm" className="mt-2" onClick={() => { navigator.clipboard?.writeText(`Connexion LC Digitale : ${window.location.origin}/connexion — choisissez « Se connecter avec un code », email ${code.email}, code ${code.code}`); toast.success("Message copié"); }}><Copy /> Copier le message</Button>
      </div>}
      {link && <div className="mt-4 rounded-xl border border-primary bg-primary/5 p-4">
        <p className="text-sm">Lien d'activation pour <strong>{link.email}</strong> — à transmettre directement au restaurateur :</p>
        <div className="mt-2 flex gap-2"><Input readOnly value={link.link} onFocus={(e) => e.target.select()} aria-label="Lien d'activation" /><Button size="icon" onClick={() => { navigator.clipboard?.writeText(link.link); toast.success("Lien copié"); }} aria-label="Copier"><Copy /></Button></div>
      </div>}
      <section className="mt-8 rounded-xl border border-border bg-card p-4">
        <h2 className="flex items-center gap-2 text-3xl"><KeyRound className="h-6 w-6 text-primary" /> Code PIN cuisine</h2>
        <p className="text-sm text-muted-foreground">Verrouille la tablette de cuisine ou de salle (bouton « Verrouiller », ou automatiquement après 5 minutes sans activité). L'équipe la déverrouille avec ce code, sans se reconnecter. {pinState?.enabled ? "Un code est actif." : "Aucun code pour le moment."}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Input inputMode="numeric" type="password" maxLength={6} placeholder="4 à 6 chiffres" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="w-40" aria-label="Nouveau code PIN" />
          <Button onClick={() => savePin(pin)} disabled={pin.length < 4}>{pinState?.enabled ? "Changer le code" : "Activer le code"}</Button>
          {pinState?.enabled && <Button variant="ghost" onClick={() => savePin(null)}>Supprimer le code</Button>}
        </div>
      </section>
    </div>
  );
}
