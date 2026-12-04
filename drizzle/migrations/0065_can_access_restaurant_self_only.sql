CREATE OR REPLACE FUNCTION public.can_access_restaurant(_user_id uuid, _restaurant_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select (auth.uid() is null or _user_id = auth.uid()) and (
    public.has_role(_user_id, 'admin') or exists (
      select 1 from public.restaurant_members where user_id = _user_id and restaurant_id = _restaurant_id))
$function$;