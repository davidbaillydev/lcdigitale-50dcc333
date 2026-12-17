-- Fixtures are transaction-local; no real restaurant or order is changed.
BEGIN;
DO $$
DECLARE restaurant uuid := gen_random_uuid(); manager uuid := gen_random_uuid();
        kitchen uuid := gen_random_uuid(); outsider uuid := gen_random_uuid();
        variant uuid; option_id uuid; group_id uuid; affected integer;
BEGIN
 PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
 INSERT INTO public.restaurants(id,slug,name,menu_key,active) VALUES(restaurant,'price-test-'||substr(restaurant::text,1,8),'Price permission test','vierge',false);
 INSERT INTO public.restaurant_members(restaurant_id,user_id,role) VALUES(restaurant,manager,'manager'),(restaurant,kitchen,'kitchen');
 INSERT INTO public.option_groups(restaurant_id,name) VALUES(restaurant,'Extras') RETURNING id INTO group_id;
 INSERT INTO public.product_variants(restaurant_id,product_id,name,price) VALUES(restaurant,'dish','XL',10) RETURNING id INTO variant;
 INSERT INTO public.option_items(restaurant_id,group_id,name,price) VALUES(restaurant,group_id,'Cheddar',2) RETURNING id INTO option_id;
 PERFORM set_config('request.jwt.claims',json_build_object('sub',manager,'role','authenticated')::text,true);
 SET LOCAL ROLE authenticated;
 UPDATE public.product_variants SET price=12 WHERE id=variant;
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>1 THEN RAISE EXCEPTION 'Manager could not update variant'; END IF;
 UPDATE public.option_items SET price=3 WHERE id=option_id;
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>1 THEN RAISE EXCEPTION 'Manager could not update supplement'; END IF;
 BEGIN
  UPDATE public.product_variants SET is_default=NOT is_default WHERE id=variant;
  RAISE EXCEPTION 'Unexpected structure access' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL; END;
 PERFORM set_config('request.jwt.claims',json_build_object('sub',kitchen,'role','authenticated')::text,true);
 BEGIN
  UPDATE public.option_items SET price=0 WHERE id=option_id;
  RAISE EXCEPTION 'Unexpected kitchen price access' USING ERRCODE='XX000';
 EXCEPTION WHEN raise_exception THEN NULL; END;
 UPDATE public.option_items SET is_available=false WHERE id=option_id;
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>1 THEN RAISE EXCEPTION 'Kitchen availability lost'; END IF;
 PERFORM set_config('request.jwt.claims',json_build_object('sub',outsider,'role','authenticated')::text,true);
 UPDATE public.product_variants SET price=0 WHERE id=variant;
 GET DIAGNOSTICS affected=ROW_COUNT;
 IF affected<>0 THEN RAISE EXCEPTION 'Cross-restaurant update allowed'; END IF;
 RESET ROLE;
END $$;
ROLLBACK;