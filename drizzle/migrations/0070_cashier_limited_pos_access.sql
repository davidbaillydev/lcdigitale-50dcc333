ALTER TABLE public.restaurant_members DROP CONSTRAINT restaurant_members_role_check;
ALTER TABLE public.restaurant_members ADD CONSTRAINT restaurant_members_role_check CHECK (role IN ('manager','kitchen','cashier'));
CREATE OR REPLACE FUNCTION public.can_access_restaurant(_user_id uuid, _restaurant_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT (auth.uid() IS NULL OR _user_id = auth.uid()) AND (
 public.has_role(_user_id,'admin') OR EXISTS (
 SELECT 1 FROM public.restaurant_members WHERE user_id=_user_id AND restaurant_id=_restaurant_id AND role IN ('manager','kitchen')))
$$;
CREATE OR REPLACE FUNCTION public.can_use_pos(_user_id uuid, _restaurant_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
 SELECT (auth.uid() IS NULL OR _user_id=auth.uid()) AND (
 public.is_restaurant_manager(_user_id,_restaurant_id) OR EXISTS (
 SELECT 1 FROM public.restaurant_members WHERE user_id=_user_id AND restaurant_id=_restaurant_id AND role='cashier'))
$$;
REVOKE ALL ON FUNCTION public.can_use_pos(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.can_use_pos(uuid,uuid) TO authenticated,service_role;
ALTER POLICY "Signed-in see active or agency sees all" ON public.restaurants TO authenticated USING (active OR (SELECT public.has_role((SELECT auth.uid()),'admin')) OR id IN (SELECT restaurant_id FROM public.restaurant_members WHERE user_id=(SELECT auth.uid()) AND role='cashier'));