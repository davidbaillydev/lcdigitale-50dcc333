import { createHash } from "node:crypto";
import { AwsClient } from "aws4fetch";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Independent WORM vault (Scaleway Object Storage, S3-compatible, Object Lock COMPLIANCE). */
export const VAULT_RETENTION_YEARS = 6;

export function vaultConfig() {
  const accessKeyId = process.env["SCW_ACCESS_KEY"], secretAccessKey = process.env["SCW_SECRET_KEY"];
  const bucket = process.env["SCW_VAULT_BUCKET"], region = process.env["SCW_REGION"] || "fr-par";
  if (!accessKeyId || !secretAccessKey || !bucket) return null;
  return { client: new AwsClient({ accessKeyId, secretAccessKey, region, service: "s3" }), base: `https://${bucket}.s3.${region}.scw.cloud`, bucket, region };
}

export function retainUntil(from: Date): Date {
  const d = new Date(from); d.setUTCFullYear(d.getUTCFullYear() + VAULT_RETENTION_YEARS); return d;
}

/** Object Lock PUTs require Content-MD5. */
function md5b64(body: string) { return createHash("md5").update(body, "utf8").digest("base64"); }

async function putLocked(cfg: NonNullable<ReturnType<typeof vaultConfig>>, key: string, body: string, until: Date) {
  const res = await cfg.client.fetch(`${cfg.base}/${key}`, { method: "PUT", body, headers: {
    "Content-Type": "application/json", "Content-MD5": md5b64(body), "If-None-Match": "*",
    "x-amz-object-lock-mode": "COMPLIANCE", "x-amz-object-lock-retain-until-date": until.toISOString(),
  } });
  if (!res.ok) throw new Error(`Vault PUT ${res.status}: ${(await res.text()).slice(0, 300)}`);
}

/** Copy one archive (content + seal) to the vault, once. Returns true when copied or already present. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function pushArchiveToVault(admin: SupabaseClient<any>, a: { id: string; restaurantId: string; createdAt: string; content: string; seal: Record<string, unknown>; hash: string }): Promise<boolean> {
  const cfg = vaultConfig(); if (!cfg) return false;
  const { data: done } = await admin.from("pos_vault_copies").select("archive_id").eq("archive_id", a.id).maybeSingle();
  if (done) return true;
  const until = retainUntil(new Date(a.createdAt));
  const objectKey = `${a.restaurantId}/${a.createdAt.slice(0, 7)}/${a.id}.json`, sealKey = objectKey.replace(/\.json$/, ".seal.json");
  await putLocked(cfg, objectKey, a.content, until);
  await putLocked(cfg, sealKey, JSON.stringify({ archiveId: a.id, algorithm: "Ed25519", hash: a.hash, ...a.seal }), until);
  const { error } = await admin.from("pos_vault_copies").insert({ archive_id: a.id, restaurant_id: a.restaurantId, object_key: objectKey, seal_key: sealKey, hash: a.hash, retain_until: until.toISOString() });
  if (error) throw new Error("Registre coffre indisponible.");
  return true;
}

/** Backfill archives not yet in the vault. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function syncVault(admin: SupabaseClient<any>, limit = 50) {
  if (!vaultConfig()) return { configured: false, copied: 0, failures: [] as string[] };
  const { publicKeyPem } = await import("./pos-archive-sign.server").then((m) => ({ publicKeyPem: m.signArchive("").publicKeyPem }));
  const { data: rows } = await admin.from("pos_fiscal_archives").select("id, restaurant_id, created_at, content_text, hash, signature, signing_key_id, kind, period_key, pos_vault_copies(archive_id)").order("created_at").limit(500);
  let copied = 0; const failures: string[] = [];
  for (const r of (rows ?? []).filter((x) => !(x.pos_vault_copies as unknown[] | null)?.length).slice(0, limit)) {
    try {
      await pushArchiveToVault(admin, { id: r.id, restaurantId: r.restaurant_id, createdAt: r.created_at, content: r.content_text, hash: r.hash,
        seal: { signature: r.signature, keyId: r.signing_key_id, publicKeyPem, kind: r.kind, periodKey: r.period_key } });
      await admin.rpc("pos_append_jet", { _restaurant: r.restaurant_id, _type: "archive_vaulted", _actor: null, _details: { archiveId: r.id, hash: r.hash } });
      copied++;
    } catch (e) { failures.push(`${r.id}:${(e as Error).message}`); }
  }
  return { configured: true, copied, failures };
}

/** Presigned, time-limited read links (max 7 days) pointing straight at the vault. */
export async function presign(key: string, seconds = 7 * 24 * 3600) {
  const cfg = vaultConfig(); if (!cfg) throw new Error("Coffre-fort non configuré.");
  const url = new URL(`${cfg.base}/${key}`); url.searchParams.set("X-Amz-Expires", String(Math.min(seconds, 604800)));
  const signed = await cfg.client.sign(url.toString(), { method: "GET", aws: { signQuery: true } });
  return signed.url;
}
