import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { hasKitchenPin, revokeKitchenAccess, renewKitchenAccess } from "@/lib/kitchen-pin.functions";
import { KitchenLock } from "@/components/KitchenLock";
import { Button } from "@/components/ui/button";

/** Locked screens must not mount order queries, Realtime or offline snapshots. */
export function KitchenAccessGate({ restaurantId, name, children }: { restaurantId: string; name: string; children: (lock: () => void, pinEnabled: boolean) => ReactNode }) {
  const checkPin = useServerFn(hasKitchenPin);
  const revoke = useServerFn(revokeKitchenAccess);
  const renew = useServerFn(renewKitchenAccess);
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<"checking" | "error" | "unconfigured" | "locked" | "open">("checking");
  const [pinEnabled, setPinEnabled] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setStatus("checking");
    checkPin({ data: { restaurantId } }).then(async ({ enabled, required }) => {
      if (enabled || required) {
        await revoke({ data: { restaurantId } });
        queryClient.removeQueries({ queryKey: ["kitchen-history", restaurantId] });
        try { localStorage.removeItem(`kitchen-offline:snapshot:${restaurantId}`); } catch { /* unavailable */ }
      }
      if (!active) return;
      setPinEnabled(enabled);
      setStatus(enabled ? "locked" : required ? "unconfigured" : "open");
    }).catch(() => { if (active) setStatus("error"); });
    return () => { active = false; };
  }, [restaurantId, checkPin, revoke, queryClient, retry]);
  const lock = useCallback(() => {
    if (!pinEnabled) return;
    setStatus("locked");
    queryClient.removeQueries({ queryKey: ["kitchen-history", restaurantId] });
    // Purge the shared-device snapshot: it must not outlive a revoked unlock.
    try { localStorage.removeItem(`kitchen-offline:snapshot:${restaurantId}`); } catch { /* unavailable */ }
    void revoke({ data: { restaurantId } }).catch(() => setStatus("error"));
  }, [pinEnabled, restaurantId, revoke, queryClient]);
  useEffect(() => {
    if (!pinEnabled || status !== "open") return;
    let lastActivity = Date.now();
    let timer = setTimeout(lock, 5 * 60_000);
    const reset = () => { lastActivity = Date.now(); clearTimeout(timer); timer = setTimeout(lock, 5 * 60_000); };
    const heartbeat = setInterval(() => {
      if (Date.now() - lastActivity >= 5 * 60_000) { lock(); return; }
      void renew({ data: { restaurantId } }).then((r) => { if (!r.ok) lock(); }).catch(lock);
    }, 60_000);
    window.addEventListener("pointerdown", reset);
    window.addEventListener("keydown", reset);
    return () => { clearTimeout(timer); clearInterval(heartbeat); window.removeEventListener("pointerdown", reset); window.removeEventListener("keydown", reset); };
  }, [pinEnabled, status, lock, renew, restaurantId]);
  if (status === "checking") return <p role="status" className="p-6 text-muted-foreground">Vérification de l'accès cuisine…</p>;
  if (status === "error") return <div className="p-6"><p role="alert">Impossible de vérifier l'accès cuisine.</p><Button onClick={() => setRetry((n) => n + 1)}>Réessayer</Button></div>;
  if (status === "unconfigured") return <div className="p-6"><p role="alert">Accès cuisine fermé : demandez à l’agence de configurer le code PIN.</p><Button onClick={() => setRetry((n) => n + 1)}>Réessayer</Button></div>;
  if (status === "locked") return <KitchenLock restaurantId={restaurantId} name={name} onUnlock={() => setStatus("open")} />;
  return children(lock, pinEnabled);
}