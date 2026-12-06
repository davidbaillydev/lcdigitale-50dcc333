import { z } from "zod";

export const APP_KEYS = ["caisse", "cuisine", "borne", "livreur", "display"] as const;
export type AppKey = (typeof APP_KEYS)[number];
export const appKeySchema = z.enum(APP_KEYS);

export type AppMeta = { key: AppKey; name: string; tagline: string; audience: string; native: boolean };

/** Catalogue des applications installables : nom, promesse et public. */
export const APPS: readonly AppMeta[] = [
  { key: "caisse", name: "LC Caisse", tagline: "Encaissez au comptoir et imprimez vos tickets en direct, en Wi-Fi ou Bluetooth.", audience: "Caissiers et gérant", native: true },
  { key: "cuisine", name: "LC Cuisine", tagline: "Recevez chaque commande avec un signal sonore et imprimez les bons de préparation.", audience: "Équipe cuisine", native: true },
  { key: "borne", name: "LC Borne", tagline: "Laissez vos clients commander et payer seuls, en plein écran.", audience: "Clients sur place", native: true },
  { key: "livreur", name: "LC Livreur", tagline: "Les courses du jour, l'itinéraire et la remise en un geste.", audience: "Livreurs", native: false },
  { key: "display", name: "LC Display", tagline: "Affichez en salle les numéros en préparation et prêts à retirer.", audience: "Écran en salle", native: false },
];

export const appMeta = (key: AppKey): AppMeta => APPS.find((a) => a.key === key) ?? APPS[0]!;

/** Apps activées pour un restaurant : opt-in strict, liste `enabled_features.apps`. */
export function enabledAppsOf(raw: unknown): AppKey[] {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const list = Array.isArray(o["apps"]) ? o["apps"] : [];
  return APP_KEYS.filter((k) => list.includes(k));
}

export const releaseSchema = z.object({
  appKey: appKeySchema,
  version: z.string().trim().regex(/^[0-9A-Za-z.\-]{1,30}$/, "Version invalide (ex. 1.0.2)"),
  notes: z.string().trim().max(2000),
  storagePath: z.string().regex(/^(caisse|cuisine|borne|livreur|display)\/[0-9a-f-]{36}\.apk$/),
  sizeBytes: z.number().int().min(1).max(200 * 1024 * 1024),
});

export const formatSize = (b: number) => `${(b / 1024 / 1024).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`;
