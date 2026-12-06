ALTER POLICY "Managers manage option groups" ON public.option_groups TO authenticated USING(public.is_restaurant_manager(auth.uid(),restaurant_id)) WITH CHECK(public.is_restaurant_manager(auth.uid(),restaurant_id));
CREATE FUNCTION public.guard_option_group_financial_access() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.role()='service_role' OR public.has_role(auth.uid(),'admin') THEN IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF; END IF;
 IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'Création et suppression des groupes réservées à l’agence'; END IF;
 IF (to_jsonb(NEW)-'name'-'sort_order') IS DISTINCT FROM (to_jsonb(OLD)-'name'-'sort_order') THEN RAISE EXCEPTION 'Conditions tarifaires des groupes réservées à l’agence'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER option_groups_financial_guard BEFORE INSERT OR UPDATE OR DELETE ON public.option_groups FOR EACH ROW EXECUTE FUNCTION public.guard_option_group_financial_access();
ALTER POLICY "Managers manage product option groups" ON public.product_option_groups TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()),'admin'))) WITH CHECK ((SELECT public.has_role((SELECT auth.uid()),'admin')) AND EXISTS(SELECT 1 FROM public.option_groups g WHERE g.id=product_option_groups.group_id AND g.restaurant_id=product_option_groups.restaurant_id));