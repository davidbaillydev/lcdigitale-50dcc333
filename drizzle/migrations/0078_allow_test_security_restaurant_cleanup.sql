CREATE OR REPLACE FUNCTION public.approved_restaurant_test_cleanup(_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT coalesce(current_setting('lc.restaurant_cleanup',true),'')=_id::text AND public.has_role(auth.uid(),'admin') AND EXISTS (
 SELECT 1 FROM public.restaurants r WHERE r.id=_id AND NOT r.active AND (r.id,r.slug,r.name) IN (
 ('00000000-0000-4000-8000-00000000cb01'::uuid,'verification-cb-admin','TEST ADMIN CB — Vérification'),
 ('7ce5932a-1a7b-4707-a8bb-1d87cd9b3650'::uuid,'verification-caisse-20261107','Vérification caisse avancée — TEST'),
 ('25bdf14e-05b8-4686-ad58-db401cd77ad7'::uuid,'test-integrite-caisse','TEST Intégrité Caisse'),
 ('c2481931-bd88-4c0d-83bd-e795ce02b0f5'::uuid,'test-security-c2481931','Vérification sécurité LC')))
 AND NOT EXISTS (SELECT 1 FROM public.orders WHERE restaurant_id=_id AND payment_ref IS NOT NULL AND payment_ref NOT LIKE 'admin-test:%')
 AND NOT EXISTS (SELECT 1 FROM public.orders WHERE restaurant_id=_id AND NOT is_test AND source<>'pos')
 AND NOT EXISTS (SELECT 1 FROM public.restaurant_invoices WHERE restaurant_id=_id)
 AND NOT EXISTS (SELECT 1 FROM public.order_refunds WHERE restaurant_id=_id);
$function$;