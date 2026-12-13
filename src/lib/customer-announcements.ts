/** Annonces des nouveautés aux clients (Kaito) — règles pures partagées entre console agence, site de commande et envoi e-mail. */
import { featuresOf, type FeatureKey } from "@/lib/features";

export type CustomerAnnouncement = { id: string; title: string; body: string; required_feature: string | null; status: string; published_at: string | null };

/** Modules qui peuvent restreindre une annonce aux seuls restaurants concernés. */
export const CUSTOMER_ANNOUNCEMENT_SCOPES = [
  ["loyalty", "Restaurants avec la fidélité"],
  ["livraison", "Restaurants avec la livraison"],
  ["reservation", "Restaurants avec la réservation"],
] as const satisfies readonly (readonly [FeatureKey, string])[];
export type CustomerAnnouncementScope = (typeof CUSTOMER_ANNOUNCEMENT_SCOPES)[number][0];
export const isCustomerScope = (v: unknown): v is CustomerAnnouncementScope => CUSTOMER_ANNOUNCEMENT_SCOPES.some(([k]) => k === v);
export const scopeLabel = (v: string | null) => CUSTOMER_ANNOUNCEMENT_SCOPES.find(([k]) => k === v)?.[1] ?? "Tous les restaurants";

/** Le bandeau disparaît de lui-même après ce délai. */
export const CUSTOMER_ANNOUNCEMENT_WINDOW_DAYS = 30;
export const customerAnnouncementSince = (now = Date.now()) => new Date(now - CUSTOMER_ANNOUNCEMENT_WINDOW_DAYS * 86_400_000).toISOString();

/** Une annonce liée à un module ne concerne que les restaurants où il est actif ; un module inconnu ne concerne personne. */
export function concernsRestaurant(requiredFeature: string | null, enabledFeatures: unknown) {
  if (!requiredFeature) return true;
  return isCustomerScope(requiredFeature) && featuresOf(enabledFeatures)[requiredFeature];
}

/** Annonce à afficher sur le site d'un restaurant : la plus récente, publiée, dans le délai, concernée et non refermée. */
export function currentCustomerAnnouncement(list: CustomerAnnouncement[], dismissed: string[], enabledFeatures: unknown, now = Date.now()) {
  const since = customerAnnouncementSince(now);
  return list
    .filter((a) => a.status === "published" && !!a.published_at && a.published_at >= since && !dismissed.includes(a.id) && concernsRestaurant(a.required_feature, enabledFeatures))
    .sort((a, b) => (b.published_at ?? "").localeCompare(a.published_at ?? ""))[0] ?? null;
}

export const DISMISSED_KEY = "lc-annonces-fermees";
export function parseDismissed(raw: string | null): string[] {
  try { const v: unknown = JSON.parse(raw ?? "[]"); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(-50) : []; } catch { return []; }
}
