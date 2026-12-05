import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { featuresOf } from "@/lib/features";
import { restaurantRole } from "@/lib/staff-access";
import { Button } from "@/components/ui/button";
import { StaffContext, type StaffRestaurant, type StaffState } from "@/hooks/use-staff";

export function StaffProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Omit<StaffState, "refresh">>({
    loading: true,
    user: null,
    isAgency: false,
    restaurants: [],
    error: null,
  });

  const load = useCallback(async () => {
    setState((current) => ({ ...current, loading: true, error: null }));
    try {
      const { data, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      const user = data.user;
      if (!user) {
        setState({ loading: false, user: null, isAgency: false, restaurants: [], error: null });
        return;
      }
      const [roleResult, memberResult] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", user.id),
        supabase.from("restaurant_members").select("restaurant_id, role").eq("user_id", user.id),
      ]);
      if (roleResult.error) throw roleResult.error;
      if (memberResult.error) throw memberResult.error;
      const roles = roleResult.data ?? [];
      const members = memberResult.data ?? [];
      const isAgency = roles.some((r) => r.role === "admin");
      const ids = members.map((m) => m.restaurant_id);
      let query = supabase
        .from("restaurants")
        .select(
          "id, slug, name, city, address, phone, logo_url, brand, config, enabled_features, active",
        )
        .order("sort_order")
        .order("name");
      if (!isAgency)
        query = query.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
      const { data: rows, error } = await query;
      if (error) throw error;
      const restaurants = (rows ?? []).map((r) => {
        const mine = members.filter((m) => m.restaurant_id === r.id).map((m) => m.role);
        const role = restaurantRole(isAgency, mine);
        return {
          ...r,
          brand: (r.brand ?? {}) as StaffRestaurant["brand"],
          config: r.config as Record<string, unknown> | null,
          features: featuresOf(r.enabled_features),
          role,
        };
      });
      setState({ loading: false, user, isAgency, restaurants, error: null });
    } catch (error) {
      setState((current) => ({
        ...current,
        loading: false,
        error:
          error instanceof Error ? error.message : "Chargement des accès professionnels impossible",
      }));
    }
  }, []);

  useEffect(() => {
    void load();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED")
        setTimeout(() => void load(), 0);
    });
    return () => sub.subscription.unsubscribe();
  }, [load]);

  const value = useMemo(() => ({ ...state, refresh: () => void load() }), [state, load]);
  return (
    <StaffContext.Provider value={value}>
      {state.error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-center gap-3 border-b border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <span>Impossible de vérifier les accès professionnels : {state.error}</span>
          <Button size="sm" variant="secondary" onClick={() => void load()}>
            Réessayer
          </Button>
        </div>
      )}
      {children}
    </StaffContext.Provider>
  );
}
