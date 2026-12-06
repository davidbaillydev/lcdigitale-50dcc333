CREATE TABLE public.kitchen_access_sessions (
 user_id uuid NOT NULL, session_id uuid NOT NULL, restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
 pin_hash text NOT NULL, expires_at timestamptz NOT NULL, PRIMARY KEY(user_id,session_id,restaurant_id)
);
GRANT ALL ON public.kitchen_access_sessions TO service_role;
ALTER TABLE public.kitchen_access_sessions ENABLE ROW LEVEL SECURITY;
CREATE INDEX kitchen_access_sessions_restaurant_idx ON public.kitchen_access_sessions(restaurant_id);

CREATE OR REPLACE FUNCTION public.can_read_restaurant_orders(_restaurant uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT public.can_access_restaurant(auth.uid(),_restaurant) AND (
 public.is_restaurant_manager(auth.uid(),_restaurant) OR EXISTS (
 SELECT 1 FROM public.kitchen_access_sessions s JOIN public.restaurant_kitchen_pins p ON p.restaurant_id=s.restaurant_id
 WHERE s.user_id=auth.uid() AND s.session_id=NULLIF(auth.jwt()->>'session_id','')::uuid AND s.restaurant_id=_restaurant AND s.expires_at>now() AND s.pin_hash=p.pin_hash
 ));
$$;
REVOKE ALL ON FUNCTION public.can_read_restaurant_orders(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_read_restaurant_orders(uuid) TO authenticated,service_role;
ALTER POLICY "Restaurant staff read orders" ON public.orders TO authenticated USING(public.can_read_restaurant_orders(restaurant_id));
ALTER POLICY "Restaurant staff update orders" ON public.orders TO authenticated USING(public.can_read_restaurant_orders(restaurant_id)) WITH CHECK(public.can_read_restaurant_orders(restaurant_id));

CREATE OR REPLACE FUNCTION public.revoke_kitchen_access(_restaurant uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 DELETE FROM public.kitchen_access_sessions WHERE user_id=auth.uid() AND session_id=NULLIF(auth.jwt()->>'session_id','')::uuid AND restaurant_id=_restaurant;
$$;
REVOKE ALL ON FUNCTION public.revoke_kitchen_access(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.revoke_kitchen_access(uuid) TO authenticated;
CREATE OR REPLACE FUNCTION public.renew_kitchen_access(_restaurant uuid) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.can_access_restaurant(auth.uid(),_restaurant) THEN RETURN false; END IF;
 UPDATE public.kitchen_access_sessions s SET expires_at=now()+interval '5 minutes'
 WHERE s.user_id=auth.uid() AND s.session_id=NULLIF(auth.jwt()->>'session_id','')::uuid AND s.restaurant_id=_restaurant AND s.expires_at>now()
 AND EXISTS(SELECT 1 FROM public.restaurant_kitchen_pins p WHERE p.restaurant_id=s.restaurant_id AND p.pin_hash=s.pin_hash);
 RETURN FOUND;
END; $$;
REVOKE ALL ON FUNCTION public.renew_kitchen_access(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.renew_kitchen_access(uuid) TO authenticated;

ALTER POLICY "Managers insert option items" ON public.option_items TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()),'admin')) AND EXISTS(SELECT 1 FROM public.option_groups g WHERE g.id=option_items.group_id AND g.restaurant_id=option_items.restaurant_id));
ALTER POLICY "Managers delete option items" ON public.option_items TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()),'admin')));
ALTER POLICY "Managers insert variants" ON public.product_variants TO authenticated WITH CHECK ((SELECT public.has_role((SELECT auth.uid()),'admin')));
ALTER POLICY "Managers delete variants" ON public.product_variants TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()),'admin')));
CREATE OR REPLACE FUNCTION public.guard_menu_option_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.role()='service_role' OR public.has_role(auth.uid(),'admin') THEN RETURN NEW; END IF;
 IF NEW.id IS DISTINCT FROM OLD.id OR NEW.restaurant_id IS DISTINCT FROM OLD.restaurant_id OR NEW.price IS DISTINCT FROM OLD.price THEN RAISE EXCEPTION 'Tarifs et identifiants réservés à l’agence'; END IF;
 IF TG_TABLE_NAME='option_items' AND (to_jsonb(NEW)->'group_id') IS DISTINCT FROM (to_jsonb(OLD)->'group_id') THEN RAISE EXCEPTION 'Rattachement tarifaire réservé à l’agence'; END IF;
 IF TG_TABLE_NAME='product_variants' AND ((to_jsonb(NEW)->'product_id') IS DISTINCT FROM (to_jsonb(OLD)->'product_id') OR (to_jsonb(NEW)->'is_default') IS DISTINCT FROM (to_jsonb(OLD)->'is_default')) THEN RAISE EXCEPTION 'Format tarifaire réservé à l’agence'; END IF;
 IF public.is_restaurant_manager(auth.uid(),OLD.restaurant_id) THEN RETURN NEW; END IF;
 IF (to_jsonb(NEW)-'is_available') IS DISTINCT FROM (to_jsonb(OLD)-'is_available') THEN RAISE EXCEPTION 'Seule la disponibilité peut être modifiée par l’équipe'; END IF;
 RETURN NEW;
END; $$;

CREATE FUNCTION public.guard_order_financial_snapshot() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF auth.role()='authenticated' AND (
 NEW.restaurant_id IS DISTINCT FROM OLD.restaurant_id OR NEW.items IS DISTINCT FROM OLD.items OR NEW.subtotal IS DISTINCT FROM OLD.subtotal OR NEW.total IS DISTINCT FROM OLD.total OR NEW.discount IS DISTINCT FROM OLD.discount OR NEW.delivery_fee IS DISTINCT FROM OLD.delivery_fee OR NEW.service_fee IS DISTINCT FROM OLD.service_fee OR NEW.loyalty_discount IS DISTINCT FROM OLD.loyalty_discount OR NEW.loyalty_points_redeemed IS DISTINCT FROM OLD.loyalty_points_redeemed OR NEW.currency IS DISTINCT FROM OLD.currency OR NEW.pos_discount IS DISTINCT FROM OLD.pos_discount OR NEW.pos_payments IS DISTINCT FROM OLD.pos_payments OR NEW.pos_tender IS DISTINCT FROM OLD.pos_tender OR NEW.pos_vat IS DISTINCT FROM OLD.pos_vat OR NEW.payment_status IS DISTINCT FROM OLD.payment_status OR NEW.payment_method IS DISTINCT FROM OLD.payment_method OR NEW.source IS DISTINCT FROM OLD.source
 ) THEN RAISE EXCEPTION 'Montants et règlement de la commande immuables'; END IF;
 RETURN NEW;
END; $$;
CREATE TRIGGER orders_financial_snapshot_guard BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.guard_order_financial_snapshot();