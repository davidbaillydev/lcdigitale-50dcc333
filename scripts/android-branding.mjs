import { cpSync, existsSync } from "node:fs";
import { resolve } from "node:path";

/** Copies the launcher icons of one app over the default (Cuisine) ones; only in an isolated build job. */
export function applyBranding(root, app) {
  const from = resolve(root, "android/branding", app);
  if (existsSync(from)) cpSync(from, resolve(root, "android/app/src/main/res"), { recursive: true });
}
