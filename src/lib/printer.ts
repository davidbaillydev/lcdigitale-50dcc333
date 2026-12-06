// Imprimante directe (ESC/POS) mémorisée par appareil : Bluetooth, USB/série, ou réseau Wi-Fi/Ethernet via le pont LC Print.
/* eslint-disable @typescript-eslint/no-explicit-any */
import { nativeKitchen } from "@/lib/native-kitchen";
export type PrinterType = "bluetooth" | "usb" | "network" | "rawbt";
export type PrinterConfig = { type: PrinterType; name: string; host?: string; port?: number; bridgeUrl?: string; address?: string; baud?: number; width?: 58 | 80 };

export type PrinterScope = "kitchen" | "kiosk";
/** Cuisine/caisse et borne ont chacune leur imprimante, même sur un appareil partagé. */
const KEYS: Record<PrinterScope, string> = { kitchen: "lc-direct-printer", kiosk: "lc-kiosk-printer" };
const BT_SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb", "e7810a71-73ae-499d-8c15-faa9aef0c3f2", "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "0000ff00-0000-1000-8000-00805f9b34fb", "0000ffe0-0000-1000-8000-00805f9b34fb", "0000fee7-0000-1000-8000-00805f9b34fb",
];
export const DEFAULT_BRIDGE = "http://localhost:9180";

export function getPrinter(scope: PrinterScope = "kitchen"): PrinterConfig | null {
  if (typeof window === "undefined") return null;
  try { return JSON.parse(localStorage.getItem(KEYS[scope]) ?? "null"); } catch { return null; }
}
export function savePrinter(p: PrinterConfig | null, scope: PrinterScope = "kitchen") {
  const KEY = KEYS[scope];
  const prev = getPrinter(scope);
  if (!p || !prev || prev.type !== p.type || prev.name !== p.name || prev.host !== p.host || prev.port !== p.port) resetConnections(p);
  if (p) localStorage.setItem(KEY, JSON.stringify(p)); else localStorage.removeItem(KEY);
}

export const support = () => ({
  bluetooth: nativeKitchen() !== null || (typeof navigator !== "undefined" && "bluetooth" in navigator),
  usb: typeof navigator !== "undefined" && "serial" in navigator,
  network: true,
  rawbt: true,
});

// ---- Bluetooth (BLE) ----
let btDevice: any = null;
let btChar: any = null;
let port: any = null;

/** Oublie les connexions mémorisées (ancienne imprimante) ; garde celles détectées pour `keep`. */
export function resetConnections(keep?: PrinterConfig | null) {
  if (btDevice && !(keep?.type === "bluetooth" && btDevice.name === keep.name)) {
    try { btDevice.gatt?.disconnect?.(); } catch { /* déjà déconnectée */ }
    btDevice = null; btChar = null;
  }
  if (port && keep?.type !== "usb") {
    const old = port; port = null;
    old.close?.().catch?.(() => {});
  }
}
export async function detectBluetooth(): Promise<string> {
  const bt = (navigator as any).bluetooth;
  resetConnections(null);
  btDevice = await bt.requestDevice({ acceptAllDevices: true, optionalServices: BT_SERVICES });
  btChar = null;
  await btCharacteristic();
  return btDevice.name || "Imprimante Bluetooth";
}
async function btCharacteristic() {
  if (btChar && btDevice?.gatt?.connected) return btChar;
  btChar = null;
  if (!btDevice) {
    const devs: any[] = (await (navigator as any).bluetooth?.getDevices?.()) ?? [];
    const name = getPrinter()?.name;
    btDevice = devs.find((d) => d.name === name) ?? null;
    if (!btDevice) throw new Error("Imprimante Bluetooth à reconnecter (bouton « Imprimante »).");
  }
  const server = await btDevice.gatt.connect();
  for (const s of await server.getPrimaryServices()) {
    for (const c of await s.getCharacteristics()) {
      if (c.properties.write || c.properties.writeWithoutResponse) { btChar = c; return c; }
    }
  }
  throw new Error("Cette imprimante Bluetooth n'accepte pas l'impression directe.");
}
async function sendBluetooth(data: Uint8Array) {
  const c = await btCharacteristic();
  for (let i = 0; i < data.length; i += 180) {
    const chunk = data.slice(i, i + 180);
    if (c.properties.writeWithoutResponse) await c.writeValueWithoutResponse(chunk); else await c.writeValue(chunk);
    await new Promise((r) => setTimeout(r, 20));
  }
}

// ---- USB / série ----
export async function detectUsb(): Promise<string> {
  resetConnections(null);
  port = await (navigator as any).serial.requestPort();
  const i = port.getInfo?.() ?? {};
  return i.usbVendorId ? `Imprimante USB ${i.usbVendorId.toString(16)}:${(i.usbProductId ?? 0).toString(16)}` : "Imprimante USB";
}
async function sendUsb(data: Uint8Array, baud = 9600) {
  if (!port) { const ports = await (navigator as any).serial.getPorts(); port = ports[0]; }
  if (!port) throw new Error("Imprimante USB non autorisée sur cet appareil.");
  if (!port.writable) await port.open({ baudRate: baud });
  const w = port.writable.getWriter();
  try { await w.write(data); } finally { w.releaseLock(); }
}

// ---- Réseau via pont ----
const b64 = (d: Uint8Array) => { let s = ""; d.forEach((x) => (s += String.fromCharCode(x))); return btoa(s); };
export async function bridgeHealth(url: string) {
  const r = await fetch(`${url.replace(/\/$/, "")}/health`, { signal: AbortSignal.timeout(3000) });
  if (!r.ok) throw new Error("Pont injoignable");
  return true;
}
export async function discoverNetwork(url: string): Promise<{ host: string; port: number }[]> {
  const r = await fetch(`${url.replace(/\/$/, "")}/discover`, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error("Recherche impossible");
  return (await r.json()).printers ?? [];
}
async function sendNetwork(p: PrinterConfig, data: Uint8Array) {
  const native = nativeKitchen();
  if (native && p.host) return native.print({ host: p.host, port: p.port ?? 9100, data: b64(data) }); // appli Android : TCP direct, sans pont
  const r = await fetch(`${(p.bridgeUrl || DEFAULT_BRIDGE).replace(/\/$/, "")}/print`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ host: p.host, port: p.port ?? 9100, data: b64(data) }), signal: AbortSignal.timeout(10000),
  });
  if (!r.ok) throw new Error((await r.text()) || "Échec d'impression réseau");
}

// ---- RawBT (Android) : serveur local, sinon intent / schéma d'URL ----
export const RAWBT_URL = "http://localhost:40213/";
export const isAndroid = () => typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
async function sendRawbt(data: Uint8Array, requireConfirmation = false) {
  const b = b64(data);
  try {
    const r = await fetch(RAWBT_URL, {
      method: "POST", headers: { "Content-Type": "application/octet-stream" },
      body: data as unknown as BodyInit, signal: AbortSignal.timeout(2500),
    });
    if (r.ok) return;
  } catch { /* serveur local inactif ou bloqué : repli sur l'intent */ }
  if (requireConfirmation) throw new Error("RawBT : envoi non confirmé. Activez le serveur local de l’imprimante.");
  const url = isAndroid()
    ? `intent:base64,${b}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`
    : `rawbt:data:application/octet-stream;base64,${b}`;
  const a = document.createElement("a");
  a.href = url; a.rel = "noopener"; a.style.display = "none";
  document.body.appendChild(a); a.click(); a.remove();
}

export async function sendToPrinter(p: PrinterConfig, data: Uint8Array, requireConfirmation = false) {
  if (p.type === "bluetooth" && p.address && nativeKitchen()) return nativeKitchen()!.btPrint({ address: p.address, data: b64(data) }); // appli Android : Bluetooth classique direct
  if (p.type === "bluetooth") return sendBluetooth(data);
  if (p.type === "usb") return sendUsb(data, p.baud);
  if (p.type === "rawbt") return sendRawbt(data, requireConfirmation);
  return sendNetwork(p, data);
}
