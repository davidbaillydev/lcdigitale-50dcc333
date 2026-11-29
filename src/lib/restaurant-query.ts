import type { QueryClient } from "@tanstack/react-query";
import { getRestaurant } from "./restaurants.functions";

/** Une seule lecture par carte et par visite ; le cache HTTP partagé suit la même fraîcheur. */
export const restaurantQuery = (slug: string) => ({
  queryKey: ["restaurant", slug],
  queryFn: () => getRestaurant({ data: { slug } }),
  staleTime: 5 * 60_000,
  gcTime: 30 * 60_000,
});

export function ensureRestaurant(slug: string, queryClient?: QueryClient) {
  return queryClient ? queryClient.ensureQueryData(restaurantQuery(slug)) : getRestaurant({ data: { slug } });
}
