import { useEffect, useRef, useState } from "react";
import { Gift, ScanLine, X } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import QRCode from "qrcode";
import { cardToken } from "@/lib/loyalty";
import { enrollLoyaltyOnSite } from "@/lib/loyalty.functions";

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };

/** Borne : le client présente le QR de sa carte (caméra) ou saisit son code. Jamais mémorisé sur l'appareil. */
export function KioskLoyaltyField({ token, onToken, summary, slug }: { token: string | null; onToken: (t: string | null) => void; summary: React.ReactNode; slug?: string }) {
  const [open, setOpen] = useState(false);
  const [join, setJoin] = useState(false);
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => { if (!token) setQr(null); }, [token]);
  useEffect(() => {
    if (!token || !qr || !slug) return;
    let live = true;
    QRCode.toDataURL(`${window.location.origin}/${slug}/fidelite/${token}`, { width: 320, margin: 1 }).then((u) => { if (live) setQr(u); });
    return () => { live = false; };
  }, [token, slug, qr === null]); // eslint-disable-line react-hooks/exhaustive-deps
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

  if (token && qr) return (
    <div className="space-y-3 rounded-2xl border-2 border-primary bg-primary/10 p-4 text-center">
      <p className="text-2xl font-semibold">Votre carte est créée !</p>
      <p className="text-xl">Scannez ce code avec votre téléphone pour garder votre carte. Vos points seront crédités sur cette commande.</p>
      {qr.startsWith("data:") && <img src={qr} alt="QR de votre carte fidélité" className="mx-auto h-56 w-56 rounded-xl bg-white p-2" />}
      <button className="h-14 rounded-xl bg-primary px-6 text-xl text-primary-foreground" onClick={() => setQr(null)}>C'est fait, continuer</button>
    </div>
  );
  if (token) return (
    <div className="flex items-center justify-between gap-4 rounded-2xl border-2 border-primary bg-primary/10 p-4 text-2xl">
      <span className="flex min-w-0 items-center gap-3"><Gift className="h-8 w-8 shrink-0" />{summary}</span>
      <button className="flex h-14 shrink-0 items-center gap-2 rounded-xl border px-4 text-xl" onClick={() => onToken(null)}><X className="h-6 w-6" />Retirer</button>
    </div>
  );
  if (join && slug) return <LoyaltyJoinForm slug={slug} onCancel={() => setJoin(false)} onCard={(t) => { setJoin(false); setQr("pending"); onToken(t); }} />;
  if (!open) return (
    <div className="grid gap-2 sm:grid-cols-2">
      <button className="flex h-16 w-full items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border text-2xl" onClick={() => setOpen(true)}><Gift className="h-8 w-8" />J'ai une carte fidélité</button>
      {slug && <button className="flex h-16 w-full items-center justify-center gap-3 rounded-2xl border-2 border-primary text-2xl" onClick={() => setJoin(true)}>Créer ma carte</button>}
    </div>
  );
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

/** Inscription sur place : téléphone + consentement ; un numéro déjà inscrit est renvoyé vers sa carte existante. */
function LoyaltyJoinForm({ slug, onCard, onCancel }: { slug: string; onCard: (t: string) => void; onCancel: () => void }) {
  const enroll = useServerFn(enrollLoyaltyOnSite);
  const [phone, setPhone] = useState(""); const [name, setName] = useState(""); const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState("");
  const field = "h-14 w-full rounded-xl border bg-background px-4 text-xl";
  return (
    <div className="space-y-3 rounded-2xl border-2 border-border p-4">
      <p className="flex items-center gap-2 text-2xl font-semibold"><Gift className="h-7 w-7" />Créer ma carte fidélité</p>
      <input aria-label="Téléphone" placeholder="Téléphone *" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={field} />
      <input aria-label="Prénom" placeholder="Prénom (facultatif)" value={name} onChange={(e) => setName(e.target.value)} className={field} />
      <input aria-label="E-mail" placeholder="E-mail (facultatif, pour retrouver la carte)" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
      <label className="flex items-start gap-3 text-lg">
        <input type="checkbox" className="mt-1 h-6 w-6" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>J'accepte que mon numéro serve à mon compte fidélité de ce restaurant. Je peux demander sa suppression à tout moment.</span>
      </label>
      {msg && <p className="text-lg text-destructive">{msg}</p>}
      <div className="flex gap-2">
        <button className="h-14 flex-1 rounded-xl bg-primary px-5 text-xl text-primary-foreground disabled:opacity-50" disabled={!consent || busy || phone.trim().length < 8} onClick={async () => {
          setBusy(true); setMsg("");
          try {
            const r = await enroll({ data: { slug, phone, consent: true, ...(name.trim() ? { name: name.trim() } : {}), ...(email.trim() ? { email: email.trim() } : {}) } });
            if (r.status === "created") onCard(r.token);
            else setMsg(r.status === "exists" ? "Ce numéro a déjà une carte : présentez-la, ou retrouvez-la depuis le site du restaurant." : "Numéro de téléphone invalide.");
          } catch (e) { setMsg(e instanceof Error ? e.message : "Erreur"); } finally { setBusy(false); }
        }}>Créer ma carte</button>
        <button className="h-14 rounded-xl border px-4 text-xl" onClick={onCancel}>Annuler</button>
      </div>
    </div>
  );
}
