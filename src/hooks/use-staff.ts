import { createContext, useContext } from "react";
import type { User } from "@supabase/supabase-js";
import type { Features } from "@/lib/features";
import type { RestaurantRole } from "@/lib/staff-access";

export type StaffRestaurant = {
  id: string;
  slug: string;
  name: string;
  city: string | null;
  logo_url: string | null;
  brand: { primary?: string; accent?: string };
  address?: string | null;
  phone?: string | null;
  config?: Record<string, unknown> | null;
  active?: boolean;
  features: Features;
  role: RestaurantRole;
};
export type StaffState = {
  loading: boolean;
  user: User | null;
  isAgency: boolean;
  restaurants: StaffRestaurant[];
  error: string | null;
  refresh: () => void;
};
export const StaffContext = createContext<StaffState | null>(null);

export function useStaff(): StaffState {
  const state = useContext(StaffContext);
  if (!state) throw new Error("useStaff doit être utilisé dans StaffProvider");
  return state;
}
