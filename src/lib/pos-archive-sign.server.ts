import { createHash, createPrivateKey, createPublicKey, sign, verify } from "node:crypto";

/** Ed25519 signing for fiscal archives; the private seed is derived from a server secret and never leaves the server. */
const PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
export function archiveKeys(secret = process.env["POS_ARCHIVE_SIGNING_SEED"]) {
  if (!secret) throw new Error("Clé de signature des archives absente.");
  const seed = createHash("sha256").update(`lc-caisse-archive:${secret}`).digest();
  const privateKey = createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, seed]), format: "der", type: "pkcs8" });
  const publicDer = createPublicKey(privateKey).export({ format: "der", type: "spki" });
  const keyId = createHash("sha256").update(publicDer).digest("hex").slice(0, 16);
  return { privateKey, publicKeyPem: createPublicKey(privateKey).export({ format: "pem", type: "spki" }).toString(), keyId };
}
export function signArchive(content: string, secret?: string) {
  const k = archiveKeys(secret);
  return { signature: sign(null, Buffer.from(content, "utf8"), k.privateKey).toString("base64"), keyId: k.keyId, publicKeyPem: k.publicKeyPem };
}
export function verifyArchiveSignature(content: string, signature: string, publicKeyPem: string): boolean {
  return verify(null, Buffer.from(content, "utf8"), createPublicKey(publicKeyPem), Buffer.from(signature, "base64"));
}
