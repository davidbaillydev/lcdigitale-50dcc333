/** Accès libre-service à la facture : code secret propre à une commande (QR du ticket, e-mail « Retrouver ma facture », réponse de l'agent). */
import QRCode from "qrcode";

/** Origine imprimée sur les tickets : la même pour tous les restaurants, y compris avec un domaine personnalisé. */
export const INVOICE_ORIGIN = "https://restaurant.lcdigitale.fr";
/** Durée pendant laquelle le code du ticket ouvre la facture. */
export const INVOICE_CODE_DAYS = 365;
export const INVOICE_CODE = /^[A-Za-z0-9_-]{16}$/;
/** Délai minimal entre deux e-mails « lien de facture » pour une même commande. */
export const INVOICE_LINK_COOLDOWN_MIN = 10;

export const invoicePath = (slug: string, code: string) => `/${encodeURIComponent(slug)}/facture/${encodeURIComponent(code)}`;
export const invoiceUrl = (slug: string, code: string, origin = INVOICE_ORIGIN) => `${origin}${invoicePath(slug, code)}`;

type SettledOrder = { is_test?: boolean | null; status: string; payment_status?: string | null; created_at?: string | null };
/**
 * Commande réglée, quel que soit le moyen : paiement confirmé (carte en ligne, terminal, caisse)
 * ou commande remise au client, moment où le règlement au comptoir, au retrait ou à la livraison a eu lieu.
 */
export function orderSettled(o: SettledOrder): boolean {
  if (o.is_test || o.status === "cancelled" || o.status === "no_show" || o.status === "awaiting_payment") return false;
  return o.payment_status === "paid" || o.status === "done";
}
export function invoiceCodeExpired(createdAt: string | null | undefined, now = Date.now()): boolean {
  const t = Date.parse(createdAt ?? "");
  return !Number.isFinite(t) || now - t > INVOICE_CODE_DAYS * 86_400_000;
}

type QrOrder = { invoice_code?: string | null; source?: string | null; is_test?: boolean; currency?: string | undefined };
type QrShop = { slug?: string | undefined; legal?: { company?: string; siret?: string } | null | undefined };
/** Adresse du QR « Ma facture » : tickets client de la borne et de la caisse, établissement facturable uniquement. */
export function ticketInvoiceUrl(o: QrOrder, kind: "kitchen" | "receipt", shop: QrShop): string | null {
  if (kind !== "receipt" || o.is_test || (o.currency ?? "EUR") !== "EUR") return null;
  if (o.source !== "kiosk" && o.source !== "pos") return null;
  if (!o.invoice_code || !INVOICE_CODE.test(o.invoice_code) || !shop.slug) return null;
  if (!shop.legal?.company?.trim() || !shop.legal?.siret?.trim()) return null;
  return invoiceUrl(shop.slug, o.invoice_code);
}
export const INVOICE_QR_TITLE = "MA FACTURE";
export const INVOICE_QR_HINT = "Scannez ce code avec votre téléphone : facture disponible dès la commande réglée.";

/** QR en SVG, sans appel asynchrone (les tickets HTML sont rendus d'un seul bloc). */
export function qrSvg(text: string, sizeMm: number): string {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size, quiet = 2;
  let path = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.modules.get(y, x)) path += `M${x + quiet} ${y + quiet}h1v1h-1z`;
  const total = n + quiet * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizeMm}mm" height="${sizeMm}mm" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges" role="img" aria-label="QR code de la facture"><rect width="${total}" height="${total}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}
