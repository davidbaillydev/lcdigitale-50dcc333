import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { getLoyaltyCard } from "@/lib/loyalty.functions";
import { cardStorageKey } from "@/lib/loyalty";
import { safeLocal } from "@/lib/safe-storage";

/** Carte fidélité d'un jeton donné, ou de celle mémorisée sur l'appareil pour ce restaurant. */
export function useLoyaltyCard(slug: string, enabled: boolean, token?: string | null) {
  const [stored, setStored] = useState<string | null>(null);
  useEffect(() => { if (token === undefined) setStored(safeLocal.get(cardStorageKey(slug))); }, [slug, token]);
  const t = token === undefined ? stored : token;
  const get = useServerFn(getLoyaltyCard);
  const q = useQuery({ queryKey: ["loyalty-card", slug, t], queryFn: () => get({ data: { slug, token: t! } }), enabled: enabled && !!t, staleTime: 30_000 });
  return { token: t, card: q.data ?? null, loading: q.isLoading };
}
