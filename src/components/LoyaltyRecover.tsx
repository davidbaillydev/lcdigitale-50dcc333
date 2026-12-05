import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Gift } from "lucide-react";
import { requestLoyaltyLink } from "@/lib/loyalty.functions";

/** Retrouver sa carte fidélité sur cet appareil : lien envoyé à l'e-mail du compte. */
export function LoyaltyRecover({ slug, phone }: { slug: string; phone?: string }) {
  const send = useServerFn(requestLoyaltyLink);
  const [open, setOpen] = useState(false);
  const [tel, setTel] = useState(phone ?? "");
  const [state, setState] = useState<"idle" | "busy" | "sent" | "error">("idle");
  if (!open) return <button type="button" className="flex items-center gap-1 text-xs text-primary underline" onClick={() => setOpen(true)}><Gift className="h-3.5 w-3.5" />Vous avez une carte fidélité ? Retrouvez votre cagnotte</button>;
  if (state === "sent") return <p role="status" className="rounded-lg bg-primary/10 p-2 text-xs">Si un compte fidélité correspond à ce numéro, un lien vers votre carte vient d'être envoyé à l'adresse e-mail associée. Ouvrez-le ici pour utiliser votre cagnotte.</p>;
  return (
    <form className="space-y-2 rounded-lg border p-2" onSubmit={async (e) => {
      e.preventDefault(); setState("busy");
      try { await send({ data: { slug, phone: tel } }); setState("sent"); } catch { setState("error"); }
    }}>
      <label htmlFor="loyalty-phone" className="block text-xs">Numéro de téléphone de votre carte fidélité</label>
      <div className="flex gap-2">
        <input id="loyalty-phone" type="tel" inputMode="tel" value={tel} onChange={(e) => setTel(e.target.value)} className="h-11 min-w-0 flex-1 rounded-md border bg-background px-3 text-sm" />
        <button type="submit" disabled={state === "busy" || tel.replace(/\D/g, "").length < 9} className="h-11 rounded-md bg-primary px-3 text-sm text-primary-foreground disabled:opacity-50">Recevoir le lien</button>
      </div>
      {state === "error" && <p className="text-xs text-destructive">Envoi impossible, réessayez dans un instant.</p>}
    </form>
  );
}
