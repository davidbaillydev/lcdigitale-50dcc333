import type { SupabaseClient } from "@supabase/supabase-js";
import { sha256, POS_SOFTWARE_VERSION } from "./pos-integrity";
import { checkPosSnapshot, type PosSnapshot } from "./pos-fiscal.server";
import { signArchive } from "./pos-archive-sign.server";

export const SYSTEM_ACTOR = "00000000-0000-0000-0000-000000000000";
const NOTICE = "Archive fiscale LC-CAISSE signée Ed25519 et scellée SHA-256. Ne vaut ni certification NF525 ni attestation éditeur tant que l’audit n’est pas obtenu.";
const DOC = "Données JSON UTF-8. Chaînes SHA-256 (tickets, tickets d’annulation, clôtures, JET) : previous_hash + saut de ligne LF + payload_text exact. Ne pas reformater payload_text. L’empreinte globale SHA-256 et la signature Ed25519 (base64, clé publique jointe) portent sur tous les octets UTF-8 de ce fichier. Conserver au moins 6 ans (LPF L102 B).";

/** Build, verify, sign and store one archive. Throws (after logging to the JET) when a chain is broken. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function createSignedArchive(admin: SupabaseClient<any>, restaurantId: string, actor: string, kind: "manual" | "month" | "year" = "manual", periodKey: string | null = null) {
  const { data: raw, error } = await admin.rpc("pos_integrity_snapshot", { _restaurant: restaurantId });
  if (error || !raw) throw new Error("Archive indisponible.");
  const snapshot = raw as unknown as PosSnapshot;
  if (!snapshot.restaurant) throw new Error("Restaurant introuvable.");
  if (!await checkPosSnapshot(snapshot)) {
    const { error: auditError } = await admin.rpc("pos_append_jet", { _restaurant: restaurantId, _type: "integrity_error", _actor: actor === SYSTEM_ACTOR ? null : actor, _details: { operation: "archive_blocked", kind, periodKey, capturedAt: snapshot.capturedAt } });
    throw new Error(auditError ? "Anomalie d’intégrité ; journalisation indisponible." : "Archive bloquée : anomalie d’intégrité détectée.");
  }
  const content = JSON.stringify({ notice: NOTICE, documentation: DOC, software: POS_SOFTWARE_VERSION, archiveKind: kind, periodKey, ...snapshot });
  const hash = await sha256(content);
  const signed = signArchive(content);
  const { data: saved, error: saveError } = await admin.from("pos_fiscal_archives").insert({ restaurant_id: restaurantId, created_by: actor, content_text: content, hash, kind, period_key: periodKey, signature: signed.signature, signing_key_id: signed.keyId }).select("id, created_at").single();
  if (saveError || !saved) throw new Error("Conservation de l’archive impossible.");
  const copy = await storeArchiveCopy(admin, restaurantId, saved.id as string, content, { hash, signature: signed.signature, keyId: signed.keyId, publicKeyPem: signed.publicKeyPem, kind, periodKey });
  await admin.rpc("pos_append_jet", { _restaurant: restaurantId, _type: copy ? "archive_copied" : "archive_copy_failed", _actor: actor === SYSTEM_ACTOR ? null : actor, _details: { archiveId: saved.id, path: copy, hash } });
  try {
    const { pushArchiveToVault } = await import("./pos-vault.server");
    const vaulted = await pushArchiveToVault(admin, { id: saved.id as string, restaurantId, createdAt: saved.created_at as string, content, hash, seal: { signature: signed.signature, keyId: signed.keyId, publicKeyPem: signed.publicKeyPem, kind, periodKey } });
    if (vaulted) await admin.rpc("pos_append_jet", { _restaurant: restaurantId, _type: "archive_vaulted", _actor: actor === SYSTEM_ACTOR ? null : actor, _details: { archiveId: saved.id, hash } });
  } catch (e) { console.error("vault push failed", e); }
  return { id: saved.id as string, createdAt: saved.created_at as string, content, hash, signature: signed.signature, publicKeyPem: signed.publicKeyPem, slug: snapshot.restaurant.slug };
}

/** Previous Paris month/year keys whose closure exists but whose periodic archive does not. */
export function duePeriods(now: Date): { month: string; year: string | null } {
  const paris = new Date(now.toLocaleString("en-US", { timeZone: "Europe/Paris" }));
  const prev = new Date(paris.getFullYear(), paris.getMonth() - 1, 1);
  const month = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;
  return { month, year: paris.getMonth() === 0 ? String(paris.getFullYear() - 1) : null };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function runPeriodicArchives(admin: SupabaseClient<any>, now = new Date()) {
  const { month, year } = duePeriods(now);
  const targets: { kind: "month" | "year"; key: string }[] = [{ kind: "month", key: month }, ...(year ? [{ kind: "year" as const, key: year }] : [])];
  let created = 0; const failures: string[] = [];
  for (const t of targets) {
    const { data: closures } = await admin.from("pos_fiscal_closures").select("restaurant_id").eq("kind", t.kind).eq("period_key", t.key);
    for (const c of closures ?? []) {
      const { data: existing } = await admin.from("pos_fiscal_archives").select("id").eq("restaurant_id", c.restaurant_id).eq("kind", t.kind).eq("period_key", t.key).maybeSingle();
      if (existing) continue;
      try { await createSignedArchive(admin, c.restaurant_id, SYSTEM_ACTOR, t.kind, t.key); created++; }
      catch (e) { failures.push(`${c.restaurant_id}:${(e as Error).message}`); }
    }
  }
  return { created, failures };
}

export const ARCHIVE_BUCKET = "pos-fiscal-archives";
/** Second copy outside the database, in private storage reachable only by the server; never overwritten. Returns the path or null. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function storeArchiveCopy(admin: SupabaseClient<any>, restaurantId: string, archiveId: string, content: string, seal: { hash: string; signature: string; keyId: string; publicKeyPem: string; kind: string; periodKey: string | null }): Promise<string | null> {
  const base = `${restaurantId}/${archiveId}`;
  const opts = { contentType: "application/json", upsert: false } as const;
  const a = await admin.storage.from(ARCHIVE_BUCKET).upload(`${base}.json`, new Blob([content], { type: "application/json" }), opts);
  const b = await admin.storage.from(ARCHIVE_BUCKET).upload(`${base}.seal.json`, new Blob([JSON.stringify({ archiveId, algorithm: "Ed25519", ...seal })], { type: "application/json" }), opts);
  return a.error || b.error ? null : `${ARCHIVE_BUCKET}/${base}.json`;
}
