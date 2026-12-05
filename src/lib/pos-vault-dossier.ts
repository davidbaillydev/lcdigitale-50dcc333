export type DossierRow = { id: string; kind: string; period: string | null; createdAt: string; hash: string; retainUntil: string; archiveUrl: string; sealUrl: string };
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const kinds: Record<string, string> = { manual: "Manuelle", month: "Mensuelle", year: "Annuelle" };
const d = (iso: string) => new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris" });

/** Self-contained HTML the agency sends to the auditor; every link is a time-limited read on the external vault. */
export function buildAuditorDossier(restaurant: string, rows: DossierRow[], expires: Date): string {
  const body = rows.map((r) => `<tr><td>${esc(d(r.createdAt))}</td><td>${esc(kinds[r.kind] ?? r.kind)}${r.period ? ` ${esc(r.period)}` : ""}</td><td><code>${esc(r.hash)}</code></td><td>${esc(d(r.retainUntil))}</td><td><a href="${esc(r.archiveUrl)}">Archive</a> · <a href="${esc(r.sealUrl)}">Sceau</a></td></tr>`).join("");
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Dossier auditeur — ${esc(restaurant)}</title>
<style>body{font:14px/1.5 system-ui;margin:2rem;color:#111}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:.4rem;text-align:left;vertical-align:top}code{font-size:11px;word-break:break-all}</style>
<h1>Archives fiscales de caisse — ${esc(restaurant)}</h1>
<p>Copies déposées dans un coffre-fort externe (Scaleway Object Storage, France) en verrouillage <strong>COMPLIANCE</strong> : aucune modification ni suppression possible avant la date de conservation, y compris par l’éditeur.</p>
<p>Liens valables jusqu’au <strong>${esc(d(expires.toISOString()))}</strong>. Vérification : SHA-256 du fichier archive = empreinte ci-dessous ; signature Ed25519 (base64) et clé publique dans le fichier sceau.</p>
<p>Ce dossier ne vaut ni certification NF525 ni attestation éditeur.</p>
<table><thead><tr><th>Créée le</th><th>Type</th><th>Empreinte SHA-256</th><th>Conservée jusqu’au</th><th>Fichiers</th></tr></thead><tbody>${body}</tbody></table></html>`;
}
