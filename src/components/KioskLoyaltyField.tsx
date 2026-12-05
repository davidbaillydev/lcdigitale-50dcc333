import { useEffect, useRef, useState } from "react";
import { Gift, ScanLine, X } from "lucide-react";
import { cardToken } from "@/lib/loyalty";

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

/** Borne : le client présente le QR de sa carte (caméra) ou saisit son code. Jamais mémorisé sur l'appareil. */
export function KioskLoyaltyField({ token, onToken, summary }: { token: string | null; onToken: (t: string | null) => void; summary: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const BD = typeof window !== "undefined" ? (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector : undefined;

  useEffect(() => {
    if (!open || !BD) return;
    let stream: MediaStream | null = null; let stop = false;
    const det = new BD({ formats: ["qr_code"] });
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: "user" } }).then(async (s) => {
      stream = s; if (!video.current) return; video.current.srcObject = s; await video.current.play().catch(() => {});
      while (!stop) {
        const r = await det.detect(video.current!).catch(() => []);
        const t = r.map((x) => cardToken(x.rawValue)).find(Boolean);
        if (t) { onToken(t); setOpen(false); break; }
        await new Promise((ok) => setTimeout(ok, 300));
      }
    }).catch(() => setErr("Caméra indisponible : saisissez le code de votre carte."));
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [open, BD, onToken]);

  if (token) return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border-2 border-primary bg-primary/10 p-4 text-2xl">
      <span className="flex min-w-0 items-center gap-3"><Gift className="h-8 w-8 shrink-0" />{summary}</span>
      <button className="flex h-14 shrink-0 items-center gap-2 rounded-xl border px-4 text-xl" onClick={() => onToken(null)}><X className="h-6 w-6" />Retirer</button>
    </div>
  );
  if (!open) return <button className="flex h-16 w-full items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border text-2xl" onClick={() => setOpen(true)}><Gift className="h-8 w-8" />J'ai une carte fidélité</button>;
  return (
    <div className="space-y-3 rounded-2xl border-2 border-border p-4">
      {BD && <video ref={video} muted playsInline className="mx-auto aspect-video w-full max-w-md rounded-xl bg-black object-cover" />}
      <p className="flex items-center gap-2 text-xl"><ScanLine className="h-6 w-6" />{BD ? "Présentez le QR de votre carte devant la caméra, ou saisissez son code." : "Saisissez le code de votre carte."}</p>
      <div className="flex gap-2">
        <input aria-label="Code de la carte fidélité" value={code} onChange={(e) => setCode(e.target.value)} className="h-14 min-w-0 flex-1 rounded-xl border bg-background px-4 text-xl" />
        <button className="h-14 rounded-xl bg-primary px-5 text-xl text-primary-foreground" onClick={() => { const t = cardToken(code); if (t) { onToken(t); setOpen(false); } else setErr("Code invalide"); }}>Valider</button>
        <button className="h-14 rounded-xl border px-4 text-xl" onClick={() => setOpen(false)}>Annuler</button>
      </div>
      {err && <p className="text-lg text-destructive">{err}</p>}
    </div>
  );
}
