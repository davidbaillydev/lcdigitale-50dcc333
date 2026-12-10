import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { EMPTY_OPTIONS, loadOptionData, type OptionData } from "./menu-options";

/** Données d'options d'un restaurant, mises à jour en direct (ruptures 1 clic). */
export function useOptionData(restaurantId: string | undefined): { data: OptionData; reload: () => void; isLoading: boolean; error: boolean } {
  const [data, setData] = useState<OptionData>(EMPTY_OPTIONS);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    setData(EMPTY_OPTIONS);
    setError(false);
    setIsLoading(Boolean(restaurantId));
    if (!restaurantId) return;
    let alive = true;
    const load = () => loadOptionData(supabase, restaurantId).then((d) => {
      if (alive) { setData(d); setError(false); }
    }).catch(() => { if (alive) setError(true); }).finally(() => { if (alive) setIsLoading(false); });
    load();
    const ch = supabase.channel(`menu-options-${restaurantId}-${Math.random().toString(36).slice(2, 8)}`);
    for (const table of ["product_variants", "option_groups", "option_items", "product_option_groups"]) {
      ch.on("postgres_changes", { event: "*", schema: "public", table, filter: `restaurant_id=eq.${restaurantId}` }, () => load());
    }
    ch.subscribe();
    const refresh = () => { if (document.visibilityState === "visible") void load(); };
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      alive = false;
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      supabase.removeChannel(ch);
    };
  }, [restaurantId, tick]);
  return useMemo(() => ({ data, reload: () => setTick((t) => t + 1), isLoading, error }), [data, isLoading, error]);
}
