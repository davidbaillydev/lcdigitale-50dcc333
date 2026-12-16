import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { applyBranding } from "./android-branding.mjs";

/** Used only in the isolated Caisse build job; Cuisine source configuration stays the default. */
export function caisseStrings(source) {
  const values = { app_name: "LC Caisse", title_activity_main: "LC Caisse", package_name: "fr.lcdigitale.caisse", custom_url_scheme: "fr.lcdigitale.caisse" };
  return source.replace(/(<string name="([^"]+)">)[^<]*(<\/string>)/g, (match, open, name, close) => values[name] ? `${open}${values[name]}${close}` : match);
}

export function prepareCaisse(root = process.cwd()) {
  const config = JSON.parse(readFileSync(resolve(root, "capacitor.caisse.config.json"), "utf8"));
  if (config.appId !== "fr.lcdigitale.caisse" || config.server.url !== "https://restaurant.lcdigitale.fr/espace") throw new Error("Unexpected Caisse configuration");
  writeFileSync(resolve(root, "capacitor.config.json"), JSON.stringify(config, null, 2) + "\n");
  const stringsPath = resolve(root, "android/app/src/main/res/values/strings.xml");
  writeFileSync(stringsPath, caisseStrings(readFileSync(stringsPath, "utf8")));
  applyBranding(root, "caisse");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  prepareCaisse();
  console.log("LC Caisse configuration prepared; build Gradle with -PlcCaisseApp=true.");
}