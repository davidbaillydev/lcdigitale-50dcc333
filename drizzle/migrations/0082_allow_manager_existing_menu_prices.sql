CREATE OR REPLACE FUNCTION public.guard_menu_option_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
 IF auth.role()='service_role' OR public.has_role(auth.uid(),'admin') THEN RETURN NEW; END IF;
 IF NEW.id IS DISTINCT FROM OLD.id OR NEW.restaurant_id IS DISTINCT FROM OLD.restaurant_id THEN RAISE EXCEPTION 'Identifiants réservés à l’agence'; END IF;
 IF TG_TABLE_NAME='option_items' AND (to_jsonb(NEW)->'group_id') IS DISTINCT FROM (to_jsonb(OLD)->'group_id') THEN RAISE EXCEPTION 'Rattachement tarifaire réservé à l’agence'; END IF;
 IF TG_TABLE_NAME='product_variants' AND ((to_jsonb(NEW)->'product_id') IS DISTINCT FROM (to_jsonb(OLD)->'product_id') OR (to_jsonb(NEW)->'is_default') IS DISTINCT FROM (to_jsonb(OLD)->'is_default')) THEN RAISE EXCEPTION 'Format tarifaire réservé à l’agence'; END IF;
 IF public.is_restaurant_manager(auth.uid(),OLD.restaurant_id) THEN RETURN NEW; END IF;
 IF (to_jsonb(NEW)-'is_available') IS DISTINCT FROM (to_jsonb(OLD)-'is_available') THEN RAISE EXCEPTION 'Seule la disponibilité peut être modifiée par l’équipe'; END IF;
 RETURN NEW;
END; $$;