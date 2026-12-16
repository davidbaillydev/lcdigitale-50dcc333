import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { applyBranding } from "./android-branding.mjs";

/** Used only in the isolated Livreur build job; Cuisine source configuration stays the default. */
export function livreurStrings(source) {
  const values = { app_name: "LC Livreur", title_activity_main: "LC Livreur", package_name: "fr.lcdigitale.livreur", custom_url_scheme: "fr.lcdigitale.livreur" };
  return source.replace(/(<string name="([^"]+)">)[^<]*(<\/string>)/g, (match, open, name, close) => values[name] ? `${open}${values[name]}${close}` : match);
}

export function prepareLivreur(root = process.cwd()) {
  const config = JSON.parse(readFileSync(resolve(root, "capacitor.livreur.config.json"), "utf8"));
  if (config.appId !== "fr.lcdigitale.livreur" || config.server.url !== "https://restaurant.lcdigitale.fr/livreur") throw new Error("Unexpected Livreur configuration");
  writeFileSync(resolve(root, "capacitor.config.json"), JSON.stringify(config, null, 2) + "\n");
  const stringsPath = resolve(root, "android/app/src/main/res/values/strings.xml");
  writeFileSync(stringsPath, livreurStrings(readFileSync(stringsPath, "utf8")));
  applyBranding(root, "livreur");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  prepareLivreur();
  console.log("LC Livreur configuration prepared; build Gradle with -PlcLivreurApp=true.");
}