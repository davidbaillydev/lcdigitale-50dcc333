import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { ExternalLink, Loader2, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { confirmOnlinePayment, submitPaylivOtp } from "@/lib/payments.functions";
import type { PaylivStep } from "@/lib/payments/payliv-pay";

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/** Attente du paiement Mobile Money sans quitter la commande : le statut est relu côté serveur auprès de PayLiv. */
export function MobileMoneyPayment({ orderId, access, step, amount, operator, onPaid, onRetry }: {
  orderId: string; access: string; step: PaylivStep; amount: string; operator: string; onPaid: () => void; onRetry: () => void;
}) {
  const confirm = useServerFn(confirmOnlinePayment);
  const sendOtp = useServerFn(submitPaylivOtp);
  const [state, setState] = useState<"waiting" | "failed">("waiting");
  const [otp, setOtp] = useState("");
  const [otpMsg, setOtpMsg] = useState<{ ok: boolean; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [started] = useState(() => Date.now());
  const deadline = step.expiresAt && !Number.isNaN(Date.parse(step.expiresAt)) ? Date.parse(step.expiresAt) : started + 600_000;
  const [now, setNow] = useState(started);
  const paid = useRef(onPaid);
  paid.current = onPaid;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (state !== "waiting") return;
    let stop = false, running = false;
    const check = async () => {
      if (running) return;
      running = true;
      try {
        const r = await confirm({ data: { orderId, access } });
        if (stop) return;
        if (r.status === "paid") { stop = true; paid.current(); }
        else if (r.status === "failed" || r.status === "retry") setState("failed");
      } catch { /* réseau instable : nouvel essai au prochain passage */ } finally { running = false; }
    };
    const t = setInterval(check, 5000);
    return () => { stop = true; clearInterval(t); };
  }, [state, orderId, access, confirm]);

  const left = Math.max(0, Math.round((deadline - now) / 1000));
  const slow = now - started > 90_000;

  if (state === "failed") {
    return (
      <div className="mt-4 space-y-3">
        <p role="alert" className="rounded-lg bg-destructive/15 p-3 text-sm font-medium">Le paiement {operator} n'a pas abouti. Votre commande n'a pas été envoyée au restaurant et rien n'a été débité.</p>
        <Button size="lg" className="w-full font-semibold" onClick={onRetry}>Réessayer le paiement</Button>
      </div>
    );
  }
  return (
    <div className="mt-4 space-y-4" aria-live="polite">
      <div className="rounded-lg border border-primary/40 bg-primary/5 p-4">
        <p className="flex items-center gap-2 text-lg font-semibold"><Smartphone className="h-5 w-5 shrink-0 text-primary" />{step.kind === "otp" ? "Saisissez votre code" : step.kind === "redirect" ? "Finalisez votre paiement" : "Validez sur votre téléphone"}</p>
        <p className="mt-2 text-sm">{step.instructions ?? `Une demande de paiement ${operator} de ${amount} a été envoyée sur votre téléphone. Validez-la avec votre code secret.`}</p>
        <p className="mt-2 text-sm font-semibold">Montant : {amount}</p>
        {step.kind === "redirect" && step.url && (
          <Button asChild className="mt-3 w-full"><a href={step.url} target="_blank" rel="noopener noreferrer">Ouvrir la page sécurisée <ExternalLink className="ml-2 h-4 w-4" /></a></Button>
        )}
        {step.kind === "otp" && (
          <form className="mt-3 space-y-2" onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true); setOtpMsg(null);
            try { setOtpMsg(await sendOtp({ data: { orderId, access, otp } })); }
            catch (err) { setOtpMsg({ ok: false, message: err instanceof Error ? err.message : "Code non transmis." }); }
            finally { setBusy(false); }
          }}>
            <Label htmlFor="mm-otp">Code reçu de {operator}</Label>
            <div className="flex gap-2">
              <Input id="mm-otp" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} className="h-12 text-lg tracking-widest" />
              <Button type="submit" className="h-12" disabled={busy || otp.length < 4}>{busy ? "Envoi…" : "Valider"}</Button>
            </div>
            {otpMsg && <p role={otpMsg.ok ? "status" : "alert"} className={otpMsg.ok ? "text-sm text-muted-foreground" : "text-sm font-medium text-destructive"}>{otpMsg.message}</p>}
          </form>
        )}
      </div>
      <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" />{left > 0 ? `En attente de votre confirmation · ${clock(left)}` : "Délai dépassé, dernière vérification en cours…"}</p>
      <p className="text-center text-xs text-muted-foreground">Ne communiquez jamais votre code secret au restaurant. Votre commande part en cuisine dès que le paiement est confirmé.</p>
      {(slow || left === 0) && (
        <div className="rounded-lg bg-muted p-3 text-xs text-muted-foreground">
          <p>Rien reçu ? Vérifiez le numéro et l'opérateur choisis. Si vous recommencez, ne validez plus la demande précédente.</p>
          <Button variant="ghost" className="mt-1 min-h-11 w-full" onClick={onRetry}>Modifier mon numéro et recommencer</Button>
        </div>
      )}
    </div>
  );
}
