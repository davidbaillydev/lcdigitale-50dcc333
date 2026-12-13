/** Annonces des nouveautés aux restaurants (Kaito) — règles pures partagées entre console agence, espace restaurant et envoi e-mail. */
import { emailButton, emailLayout, escHtml } from "@/lib/email-layout";

export type Announcement = { id: string; title: string; body: string; action: string; status: string; published_at: string | null };

/** Une annonce publiée cesse d'être proposée après ce délai, pour ne pas inonder un restaurant qui arrive. */
export const ANNOUNCEMENT_WINDOW_DAYS = 60;
export const announcementSince = (now = Date.now()) => new Date(now - ANNOUNCEMENT_WINDOW_DAYS * 86_400_000).toISOString();

/** Annonces encore à lire : publiées, récentes, et non confirmées par au moins un des restaurants concernés. Les plus anciennes d'abord. */
export function pendingAnnouncements(list: Announcement[], reads: { announcement_id: string; restaurant_id: string }[], restaurantIds: string[], now = Date.now()) {
  if (!restaurantIds.length) return [];
  const since = announcementSince(now);
  const done = new Set(reads.map((r) => `${r.announcement_id}:${r.restaurant_id}`));
  return list
    .filter((a) => a.status === "published" && !!a.published_at && a.published_at >= since && restaurantIds.some((id) => !done.has(`${a.id}:${id}`)))
    .sort((a, b) => (a.published_at ?? "").localeCompare(b.published_at ?? ""));
}

/** Restaurants pour lesquels la lecture reste à enregistrer. */
export const unreadRestaurants = (announcementId: string, reads: { announcement_id: string; restaurant_id: string }[], restaurantIds: string[]) =>
  restaurantIds.filter((id) => !reads.some((r) => r.announcement_id === announcementId && r.restaurant_id === id));

/** Destinataires de l'e-mail : gérants des restaurants en ligne, sinon l'adresse du restaurant ; une seule fois par adresse. */
export function announcementRecipients(restaurants: { id: string; active: boolean; email: string | null }[], managers: { restaurant_id: string; email: string | null | undefined }[]) {
  const out = new Set<string>();
  const valid = (e?: string | null) => (e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim()) ? e.trim().toLowerCase() : null);
  for (const r of restaurants) {
    if (!r.active) continue;
    const mine = managers.filter((m) => m.restaurant_id === r.id).map((m) => valid(m.email)).filter((e): e is string => !!e);
    const fallback = valid(r.email);
    for (const e of mine.length ? mine : fallback ? [fallback] : []) out.add(e);
  }
  return [...out];
}

const para = (s: string) => escHtml(s).replace(/\n/g, "<br>");
export function announcementEmailHtml(a: { title: string; body: string; action: string }, url: string) {
  return emailLayout({ name: "LC Digitale", color: "#007af5" }, {
    preheader: a.title,
    title: a.title,
    body: `<p style="margin:0 0 12px">Bonjour,</p><p style="margin:0 0 16px">${para(a.body)}</p>`
      + `<p style="margin:0 0 4px;font-weight:bold;color:#111827">De votre côté</p><p style="margin:0 0 12px">${a.action.trim() ? para(a.action) : "Aucune action de votre part."}</p>`
      + emailButton(url, "Ouvrir mon espace restaurant", "#007af5"),
    footer: "Vous recevez cet e-mail car vous gérez un restaurant sur la plateforme LC Digitale.",
  });
}
