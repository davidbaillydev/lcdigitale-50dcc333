/** LC Loyalty : règles pures partagées (navigateur et serveur). */
export type LoyaltySettings = {
  pointsPerEuro: number;   // points gagnés par euro payé (hors frais)
  euroPer100: number;      // valeur en euros de 100 points
  minPoints: number;       // minimum de points pour utiliser la cagnotte
  expiryMonths: number;    // expiration après inactivité
  stackWithPromo: boolean; // cumul avec codes promo / remises automatiques
  /** Toujours vrai : la cagnotte ne s'utilise qu'avec un paiement par carte bancaire vérifié (cumul inchangé). */
  cardOnly: boolean;
  /** Nom du programme vu par le client ; vide = « Fidélité {nom du restaurant} ». */
  label: string;
};

export const LOYALTY_DEFAULTS: LoyaltySettings = { pointsPerEuro: 1, euroPer100: 5, minPoints: 100, expiryMonths: 12, stackWithPromo: false, cardOnly: true, label: "" };

/** Fournisseurs en ligne où le paiement peut être verrouillé sur la carte. */
export const loyaltyCardProvider = (p: string | null | undefined) => p === "stripe" || p === "mollie";

export function loyaltySettings(raw: Partial<LoyaltySettings> | null | undefined): LoyaltySettings {
  return { ...LOYALTY_DEFAULTS, ...(raw ?? {}), cardOnly: true };
}

export const pointsValue = (points: number, s: LoyaltySettings) => Math.floor(points * s.euroPer100) / 100;

/** Points à dépenser et remise, plafonnés au montant restant ; null si non utilisable. */
export function loyaltyRedemption(balance: number, payable: number, s: LoyaltySettings, promoDiscount: number, card = true) {
  if (!card) return null;
  if (balance < s.minPoints || payable <= 0 || s.euroPer100 <= 0) return null;
  if (promoDiscount > 0 && !s.stackWithPromo) return null;
  const maxPoints = Math.floor((payable * 100) / s.euroPer100);
  const points = Math.min(balance, maxPoints);
  if (points <= 0) return null;
  return { points, discount: Math.min(pointsValue(points, s), payable) };
}

/** Points gagnés pour un montant payé hors frais (même règle que la base). */
export const pointsEarned = (net: number, s: LoyaltySettings) => Math.floor(Math.max(net, 0) * s.pointsPerEuro);

export const phoneKey = (phone: string) => phone.replace(/\D/g, "").slice(-9);

/** Extrait le jeton d'une URL de carte scannée ou d'un code saisi. */
export function cardToken(input: string): string | null {
  const m = /fidelite\/([A-Za-z0-9_-]{20,64})/.exec(input) ?? /^([A-Za-z0-9_-]{20,64})$/.exec(input.trim());
  return m ? m[1]! : null;
}

export const cardStorageKey = (slug: string) => `loyalty-card:${slug}`;

/** Nom du programme vu par le client : réglage de l'établissement, sinon nom du restaurant. */
export const loyaltyProgramName = (restaurantName: string, label?: string | null) =>
  label?.trim() || `Fidélité ${restaurantName}`;

/** Créditer des points revient à offrir de l'argent : réservé à l'agence ; un gérant peut seulement retirer. */
export function assertLoyaltyAdjustAllowed(points: number, agency: boolean) {
  if (points > 0 && !agency) throw new Error("Seule l'agence peut créditer des points ; un responsable peut uniquement en retirer.");
}
