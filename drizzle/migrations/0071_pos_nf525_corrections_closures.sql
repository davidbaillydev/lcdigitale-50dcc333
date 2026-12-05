ALTER TABLE public.pos_integrity_heads
  ADD COLUMN gt_perpetual numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN gt_perpetual_abs numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN correction_number bigint NOT NULL DEFAULT 0,
  ADD COLUMN correction_hash text NOT NULL DEFAULT repeat('0',64),
  ADD COLUMN closure_number bigint NOT NULL DEFAULT 0,
  ADD COLUMN closure_hash text NOT NULL DEFAULT repeat('0',64);

UPDATE public.pos_integrity_heads h SET
  gt_perpetual = coalesce((SELECT sum(o.total) FROM public.orders o WHERE o.restaurant_id=h.restaurant_id AND o.source='pos' AND o.pos_fiscal_hash IS NOT NULL),0)
    - coalesce((SELECT sum(e.amount) FROM public.pos_cash_events e JOIN public.orders o ON o.id=e.order_id WHERE e.restaurant_id=h.restaurant_id AND e.kind='void' AND o.pos_fiscal_hash IS NOT NULL),0),
  gt_perpetual_abs = coalesce((SELECT sum(o.total) FROM public.orders o WHERE o.restaurant_id=h.restaurant_id AND o.source='pos' AND o.pos_fiscal_hash IS NOT NULL),0)
    + coalesce((SELECT sum(e.amount) FROM public.pos_cash_events e JOIN public.orders o ON o.id=e.order_id WHERE e.restaurant_id=h.restaurant_id AND e.kind='void' AND o.pos_fiscal_hash IS NOT NULL),0);

CREATE TABLE public.pos_fiscal_corrections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id),
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id),
  session_id uuid REFERENCES public.pos_sessions(id),
  sequence bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor_id uuid,
  reason text NOT NULL,
  total numeric(12,2) NOT NULL,
  previous_hash text NOT NULL,
  hash text NOT NULL,
  payload_text text NOT NULL,
  UNIQUE(restaurant_id, sequence)
);
CREATE INDEX pos_fiscal_corrections_session_idx ON public.pos_fiscal_corrections(session_id);
GRANT SELECT ON public.pos_fiscal_corrections TO authenticated;
GRANT ALL ON public.pos_fiscal_corrections TO service_role;
ALTER TABLE public.pos_fiscal_corrections ENABLE ROW LEVEL SECURITY;
CREATE POLICY pos_corrections_agency ON public.pos_fiscal_corrections FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin'::public.app_role)));
CREATE TRIGGER pos_corrections_immutable BEFORE UPDATE OR TRUNCATE ON public.pos_fiscal_corrections FOR EACH STATEMENT EXECUTE FUNCTION public.pos_reject_mutation();
CREATE TRIGGER pos_corrections_delete_guard BEFORE DELETE ON public.pos_fiscal_corrections FOR EACH ROW EXECUTE FUNCTION public.pos_guard_test_evidence_delete();

CREATE TABLE public.pos_fiscal_closures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id),
  kind text NOT NULL CHECK (kind IN ('day','month','year')),
  period_key text NOT NULL,
  period_start timestamptz NOT NULL,
  period_end timestamptz NOT NULL,
  sequence bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  totals jsonb NOT NULL,
  gt_perpetual numeric(14,2) NOT NULL,
  previous_hash text NOT NULL,
  hash text NOT NULL,
  payload_text text NOT NULL,
  UNIQUE(restaurant_id, kind, period_key),
  UNIQUE(restaurant_id, sequence)
);
GRANT SELECT ON public.pos_fiscal_closures TO authenticated;
GRANT ALL ON public.pos_fiscal_closures TO service_role;
ALTER TABLE public.pos_fiscal_closures ENABLE ROW LEVEL SECURITY;
CREATE POLICY pos_closures_agency ON public.pos_fiscal_closures FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin'::public.app_role)));
CREATE TRIGGER pos_closures_immutable BEFORE UPDATE OR TRUNCATE ON public.pos_fiscal_closures FOR EACH STATEMENT EXECUTE FUNCTION public.pos_reject_mutation();
CREATE TRIGGER pos_closures_delete_guard BEFORE DELETE ON public.pos_fiscal_closures FOR EACH ROW EXECUTE FUNCTION public.pos_guard_test_evidence_delete();

ALTER TABLE public.pos_fiscal_archives
  ADD COLUMN kind text NOT NULL DEFAULT 'manual' CHECK (kind IN ('manual','month','year')),
  ADD COLUMN period_key text,
  ADD COLUMN signature text,
  ADD COLUMN signing_key_id text;
CREATE UNIQUE INDEX pos_fiscal_archives_period_uidx ON public.pos_fiscal_archives(restaurant_id, kind, period_key) WHERE period_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public.pos_chain_receipt() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' SET "TimeZone" TO 'UTC' AS $function$
DECLARE h public.pos_integrity_heads; payload text; digest text; BEGIN
 IF TG_OP='DELETE' THEN IF public.approved_restaurant_test_cleanup(OLD.restaurant_id) THEN RETURN OLD; END IF; IF OLD.source='pos' THEN RAISE EXCEPTION 'POS sale deletion forbidden'; END IF; RETURN OLD; END IF;
 IF TG_OP='UPDATE' THEN
  IF OLD.source='pos' AND (NEW.restaurant_id IS DISTINCT FROM OLD.restaurant_id OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.pos_fiscal_hash IS DISTINCT FROM OLD.pos_fiscal_hash OR NEW.pos_created_by IS DISTINCT FROM OLD.pos_created_by OR NEW.subtotal IS DISTINCT FROM OLD.subtotal OR NEW.delivery_fee IS DISTINCT FROM OLD.delivery_fee OR NEW.service_fee IS DISTINCT FROM OLD.service_fee) THEN RAISE EXCEPTION 'Immutable POS fiscal fields'; END IF;
  IF OLD.source<>'pos' AND (NEW.source='pos' OR NEW.pos_fiscal_hash IS NOT NULL OR NEW.pos_created_by IS NOT NULL) THEN RAISE EXCEPTION 'POS fiscal fields reserved'; END IF;
  RETURN NEW;
 END IF;
 IF NEW.source<>'pos' THEN IF NEW.pos_fiscal_hash IS NOT NULL OR NEW.pos_created_by IS NOT NULL THEN RAISE EXCEPTION 'POS fiscal fields reserved'; END IF; RETURN NEW; END IF;
 IF NEW.pos_vat IS NULL OR NEW.pos_payments IS NULL OR NEW.pos_created_by IS NULL OR NEW.is_test OR NEW.payment_status<>'paid' THEN RAISE EXCEPTION 'Complete paid POS snapshot required'; END IF;
 INSERT INTO public.pos_integrity_heads(restaurant_id) VALUES(NEW.restaurant_id) ON CONFLICT DO NOTHING;
 SELECT * INTO h FROM public.pos_integrity_heads WHERE restaurant_id=NEW.restaurant_id FOR UPDATE;
 IF NEW.pos_receipt_number<>h.receipt_number+1 THEN RAISE EXCEPTION 'POS integrity sequence mismatch'; END IF;
 h.gt_perpetual:=h.gt_perpetual+NEW.total; h.gt_perpetual_abs:=h.gt_perpetual_abs+NEW.total;
 payload:=jsonb_build_object('version','lc-pos-integrity-v1','software','LC-CAISSE 1.0.0','restaurantId',NEW.restaurant_id,'orderId',NEW.id,'number',NEW.pos_receipt_number,'at',NEW.created_at,'sessionId',NEW.pos_session_id,'actorId',NEW.pos_created_by,'items',NEW.items,'subtotal',NEW.subtotal,'discount',NEW.discount,'discountReason',NEW.pos_discount,'total',NEW.total,'vat',NEW.pos_vat,'payments',NEW.pos_payments,'gtPerpetual',h.gt_perpetual,'gtPerpetualAbs',h.gt_perpetual_abs)::text;
 digest:=encode(extensions.digest(convert_to(h.receipt_hash||E'\n'||payload,'UTF8'),'sha256'),'hex');
 NEW.pos_fiscal_hash:=digest;
 UPDATE public.pos_integrity_heads SET receipt_number=NEW.pos_receipt_number,receipt_hash=digest,gt_perpetual=h.gt_perpetual,gt_perpetual_abs=h.gt_perpetual_abs WHERE restaurant_id=NEW.restaurant_id;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.pos_receipt_evidence() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' SET "TimeZone" TO 'UTC' AS $function$
DECLARE previous text; payload text; h public.pos_integrity_heads; BEGIN
 IF NEW.source<>'pos' THEN RETURN NEW; END IF;
 SELECT * INTO h FROM public.pos_integrity_heads WHERE restaurant_id=NEW.restaurant_id;
 SELECT coalesce((SELECT hash FROM public.pos_fiscal_receipts WHERE restaurant_id=NEW.restaurant_id ORDER BY sequence DESC LIMIT 1),repeat('0',64)) INTO previous;
 IF previous=repeat('0',64) AND h.legacy_last_number>0 AND NOT EXISTS(SELECT 1 FROM public.pos_fiscal_receipts WHERE restaurant_id=NEW.restaurant_id) THEN previous:=repeat('0',64); END IF;
 payload:=jsonb_build_object('version','lc-pos-integrity-v1','software','LC-CAISSE 1.0.0','restaurantId',NEW.restaurant_id,'orderId',NEW.id,'number',NEW.pos_receipt_number,'at',NEW.created_at,'sessionId',NEW.pos_session_id,'actorId',NEW.pos_created_by,'items',NEW.items,'subtotal',NEW.subtotal,'discount',NEW.discount,'discountReason',NEW.pos_discount,'total',NEW.total,'vat',NEW.pos_vat,'payments',NEW.pos_payments,'gtPerpetual',h.gt_perpetual,'gtPerpetualAbs',h.gt_perpetual_abs)::text;
 INSERT INTO public.pos_fiscal_receipts(restaurant_id,order_id,sequence,previous_hash,hash,payload_text) VALUES(NEW.restaurant_id,NEW.id,NEW.pos_receipt_number,previous,NEW.pos_fiscal_hash,payload);
 PERFORM public.pos_append_jet(NEW.restaurant_id,'sale',NEW.pos_created_by,jsonb_build_object('orderId',NEW.id,'number',NEW.pos_receipt_number,'hash',NEW.pos_fiscal_hash));
 IF NEW.discount>0 THEN PERFORM public.pos_append_jet(NEW.restaurant_id,'discount',NEW.pos_created_by,jsonb_build_object('orderId',NEW.id,'amount',NEW.discount,'reason',NEW.pos_discount)); END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.pos_issue_correction(_order_id uuid, _actor uuid, _reason text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' SET "TimeZone" TO 'UTC' AS $function$
DECLARE o public.orders; h public.pos_integrity_heads; n bigint; vat jsonb; pays jsonb; payload text; digest text; at_time timestamptz:=clock_timestamp(); existing public.pos_fiscal_corrections; BEGIN
 SELECT * INTO existing FROM public.pos_fiscal_corrections WHERE order_id=_order_id;
 IF FOUND THEN RETURN jsonb_build_object('number',existing.sequence,'hash',existing.hash); END IF;
 SELECT * INTO o FROM public.orders WHERE id=_order_id AND source='pos';
 IF NOT FOUND THEN RAISE EXCEPTION 'Vente introuvable'; END IF;
 INSERT INTO public.pos_integrity_heads(restaurant_id) VALUES(o.restaurant_id) ON CONFLICT DO NOTHING;
 SELECT * INTO h FROM public.pos_integrity_heads WHERE restaurant_id=o.restaurant_id FOR UPDATE;
 n:=h.correction_number+1;
 SELECT coalesce(jsonb_agg(v || jsonb_build_object('ht',-coalesce((v->>'ht')::numeric,0),'vat',-coalesce((v->>'vat')::numeric,0),'ttc',-coalesce((v->>'ttc')::numeric,0))),'[]'::jsonb) INTO vat FROM jsonb_array_elements(coalesce(o.pos_vat,'[]'::jsonb)) v;
 SELECT coalesce(jsonb_agg(p || jsonb_build_object('amount',-coalesce((p->>'amount')::numeric,0))),'[]'::jsonb) INTO pays FROM jsonb_array_elements(coalesce(o.pos_payments,'[]'::jsonb)) p;
 h.gt_perpetual:=h.gt_perpetual-o.total; h.gt_perpetual_abs:=h.gt_perpetual_abs+o.total;
 payload:=jsonb_build_object('version','lc-pos-integrity-v1','software','LC-CAISSE 1.0.0','type','correction','restaurantId',o.restaurant_id,'number',n,'label','AN-'||n,'originalOrderId',o.id,'originalNumber',o.pos_receipt_number,'originalHash',o.pos_fiscal_hash,'at',at_time,'sessionId',o.pos_session_id,'actorId',_actor,'reason',_reason,'items',o.items,'total',-o.total,'vat',vat,'payments',pays,'gtPerpetual',h.gt_perpetual,'gtPerpetualAbs',h.gt_perpetual_abs)::text;
 digest:=encode(extensions.digest(convert_to(h.correction_hash||E'\n'||payload,'UTF8'),'sha256'),'hex');
 INSERT INTO public.pos_fiscal_corrections(restaurant_id,order_id,session_id,sequence,created_at,actor_id,reason,total,previous_hash,hash,payload_text) VALUES(o.restaurant_id,o.id,o.pos_session_id,n,at_time,_actor,_reason,-o.total,h.correction_hash,digest,payload);
 UPDATE public.pos_integrity_heads SET correction_number=n,correction_hash=digest,gt_perpetual=h.gt_perpetual,gt_perpetual_abs=h.gt_perpetual_abs WHERE restaurant_id=o.restaurant_id;
 PERFORM public.pos_append_jet(o.restaurant_id,'correction_receipt',_actor,jsonb_build_object('orderId',o.id,'originalNumber',o.pos_receipt_number,'number',n,'total',-o.total,'hash',digest));
 RETURN jsonb_build_object('number',n,'hash',digest);
END $function$;

CREATE OR REPLACE FUNCTION public.void_pos_sale(_restaurant_id uuid, _order_id uuid, _user_id uuid, _reason text, _request_id uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE o public.orders; c jsonb; BEGIN
 IF NOT public.is_restaurant_manager(_user_id,_restaurant_id) OR length(trim(_reason))<3 THEN RAISE EXCEPTION 'Forbidden or missing reason'; END IF;
 SELECT * INTO o FROM public.orders WHERE id=_order_id AND restaurant_id=_restaurant_id AND source='pos';
 IF NOT FOUND THEN RAISE EXCEPTION 'Vente introuvable'; END IF;
 PERFORM id FROM public.pos_sessions WHERE id=o.pos_session_id AND closed_at IS NULL FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'La session est déjà clôturée'; END IF;
 SELECT * INTO o FROM public.orders WHERE id=_order_id FOR UPDATE;
 IF o.status='cancelled' THEN RETURN jsonb_build_object('ok',true); END IF;
 INSERT INTO public.pos_cash_events(restaurant_id,session_id,order_id,kind,amount,reason,created_by,snapshot,request_id) VALUES(_restaurant_id,o.pos_session_id,o.id,'void',o.total,trim(_reason),_user_id,jsonb_build_object('receipt',o.pos_receipt_number,'payments',o.pos_payments,'vat',o.pos_vat),_request_id);
 c:=public.pos_issue_correction(o.id,_user_id,trim(_reason));
 UPDATE public.orders SET status='cancelled' WHERE id=o.id;
 RETURN jsonb_build_object('ok',true,'correction',c); END $function$;

CREATE OR REPLACE FUNCTION public.pos_close_period(_restaurant uuid, _kind text, _key text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' SET "TimeZone" TO 'UTC' AS $function$
DECLARE s timestamptz; e timestamptz; h public.pos_integrity_heads; n bigint; totals jsonb; gt numeric; payload text; digest text; id_out uuid; BEGIN
 SELECT id INTO id_out FROM public.pos_fiscal_closures WHERE restaurant_id=_restaurant AND kind=_kind AND period_key=_key;
 IF FOUND THEN RETURN id_out; END IF;
 IF _kind='day' THEN s:=(_key::date)::timestamp AT TIME ZONE 'Europe/Paris'; e:=((_key::date)+1)::timestamp AT TIME ZONE 'Europe/Paris';
 ELSIF _kind='month' THEN s:=(to_date(_key||'-01','YYYY-MM-DD'))::timestamp AT TIME ZONE 'Europe/Paris'; e:=((to_date(_key||'-01','YYYY-MM-DD')+interval '1 month')::date)::timestamp AT TIME ZONE 'Europe/Paris';
 ELSIF _kind='year' THEN s:=(to_date(_key||'-01-01','YYYY-MM-DD'))::timestamp AT TIME ZONE 'Europe/Paris'; e:=((to_date(_key||'-01-01','YYYY-MM-DD')+interval '1 year')::date)::timestamp AT TIME ZONE 'Europe/Paris';
 ELSE RAISE EXCEPTION 'Invalid closure kind'; END IF;
 IF e>now() THEN RAISE EXCEPTION 'Period not finished'; END IF;
 INSERT INTO public.pos_integrity_heads(restaurant_id) VALUES(_restaurant) ON CONFLICT DO NOTHING;
 SELECT * INTO h FROM public.pos_integrity_heads WHERE restaurant_id=_restaurant FOR UPDATE;
 WITH sales AS (SELECT * FROM public.orders WHERE restaurant_id=_restaurant AND source='pos' AND created_at>=s AND created_at<e),
 corr AS (SELECT c.*, o.pos_vat AS ovat, o.pos_payments AS opay FROM public.pos_fiscal_corrections c JOIN public.orders o ON o.id=c.order_id WHERE c.restaurant_id=_restaurant AND c.created_at>=s AND c.created_at<e),
 vat AS (SELECT rate, sum(ht) ht, sum(vat) vat, sum(ttc) ttc FROM (
   SELECT v->>'rate' rate,(v->>'ht')::numeric ht,(v->>'vat')::numeric vat,(v->>'ttc')::numeric ttc FROM sales, jsonb_array_elements(coalesce(sales.pos_vat,'[]'::jsonb)) v
   UNION ALL SELECT v->>'rate',-(v->>'ht')::numeric,-(v->>'vat')::numeric,-(v->>'ttc')::numeric FROM corr, jsonb_array_elements(coalesce(corr.ovat,'[]'::jsonb)) v) x GROUP BY rate),
 pay AS (SELECT method, sum(amount) amount FROM (
   SELECT p->>'method' method,(p->>'amount')::numeric amount FROM sales, jsonb_array_elements(coalesce(sales.pos_payments,'[]'::jsonb)) p
   UNION ALL SELECT p->>'method',-(p->>'amount')::numeric FROM corr, jsonb_array_elements(coalesce(corr.opay,'[]'::jsonb)) p) y GROUP BY method)
 SELECT jsonb_build_object(
   'salesCount',(SELECT count(*) FROM sales),'salesTotal',(SELECT coalesce(sum(total),0) FROM sales),
   'correctionsCount',(SELECT count(*) FROM corr),'correctionsTotal',(SELECT coalesce(sum(total),0) FROM corr),
   'net',(SELECT coalesce(sum(total),0) FROM sales)+(SELECT coalesce(sum(total),0) FROM corr),
   'firstReceipt',(SELECT min(pos_receipt_number) FROM sales),'lastReceipt',(SELECT max(pos_receipt_number) FROM sales),
   'vat',coalesce((SELECT jsonb_agg(jsonb_build_object('rate',rate,'ht',round(ht,2),'vat',round(vat,2),'ttc',round(ttc,2)) ORDER BY rate) FROM vat),'[]'::jsonb),
   'payments',coalesce((SELECT jsonb_agg(jsonb_build_object('method',method,'amount',round(amount,2)) ORDER BY method) FROM pay),'[]'::jsonb)) INTO totals;
 gt:=h.gt_perpetual
   - coalesce((SELECT sum(total) FROM public.orders WHERE restaurant_id=_restaurant AND source='pos' AND pos_fiscal_hash IS NOT NULL AND created_at>=e),0)
   - coalesce((SELECT sum(total) FROM public.pos_fiscal_corrections WHERE restaurant_id=_restaurant AND created_at>=e),0);
 n:=h.closure_number+1;
 payload:=jsonb_build_object('version','lc-pos-integrity-v1','software','LC-CAISSE 1.0.0','type','closure','kind',_kind,'restaurantId',_restaurant,'number',n,'periodKey',_key,'periodStart',s,'periodEnd',e,'closedAt',clock_timestamp(),'totals',totals,'gtPerpetual',gt)::text;
 digest:=encode(extensions.digest(convert_to(h.closure_hash||E'\n'||payload,'UTF8'),'sha256'),'hex');
 INSERT INTO public.pos_fiscal_closures(restaurant_id,kind,period_key,period_start,period_end,sequence,totals,gt_perpetual,previous_hash,hash,payload_text) VALUES(_restaurant,_kind,_key,s,e,n,totals,gt,h.closure_hash,digest,payload) RETURNING id INTO id_out;
 UPDATE public.pos_integrity_heads SET closure_number=n,closure_hash=digest WHERE restaurant_id=_restaurant;
 PERFORM public.pos_append_jet(_restaurant,'closure_'||_kind,NULL,jsonb_build_object('closureId',id_out,'periodKey',_key,'number',n,'hash',digest));
 RETURN id_out;
END $function$;

CREATE OR REPLACE FUNCTION public.pos_run_due_closures() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE r record; d date; today date:=(now() AT TIME ZONE 'Europe/Paris')::date; first_day date; m date; y int; done int:=0; BEGIN
 FOR r IN SELECT restaurant_id FROM public.pos_integrity_heads LOOP
  SELECT min((created_at AT TIME ZONE 'Europe/Paris')::date) INTO first_day FROM public.orders WHERE restaurant_id=r.restaurant_id AND source='pos';
  IF first_day IS NULL THEN CONTINUE; END IF;
  FOR d IN SELECT DISTINCT (created_at AT TIME ZONE 'Europe/Paris')::date FROM (
     SELECT created_at FROM public.orders WHERE restaurant_id=r.restaurant_id AND source='pos'
     UNION ALL SELECT created_at FROM public.pos_fiscal_corrections WHERE restaurant_id=r.restaurant_id) a
   WHERE (created_at AT TIME ZONE 'Europe/Paris')::date<today ORDER BY 1 LOOP
   IF NOT EXISTS(SELECT 1 FROM public.pos_fiscal_closures WHERE restaurant_id=r.restaurant_id AND kind='day' AND period_key=to_char(d,'YYYY-MM-DD')) THEN PERFORM public.pos_close_period(r.restaurant_id,'day',to_char(d,'YYYY-MM-DD')); done:=done+1; END IF;
  END LOOP;
  m:=date_trunc('month',first_day)::date;
  WHILE m<date_trunc('month',today)::date LOOP
   IF NOT EXISTS(SELECT 1 FROM public.pos_fiscal_closures WHERE restaurant_id=r.restaurant_id AND kind='month' AND period_key=to_char(m,'YYYY-MM')) THEN PERFORM public.pos_close_period(r.restaurant_id,'month',to_char(m,'YYYY-MM')); done:=done+1; END IF;
   m:=(m+interval '1 month')::date;
  END LOOP;
  y:=extract(year FROM first_day)::int;
  WHILE y<extract(year FROM today)::int LOOP
   IF NOT EXISTS(SELECT 1 FROM public.pos_fiscal_closures WHERE restaurant_id=r.restaurant_id AND kind='year' AND period_key=y::text) THEN PERFORM public.pos_close_period(r.restaurant_id,'year',y::text); done:=done+1; END IF;
   y:=y+1;
  END LOOP;
 END LOOP;
 RETURN done;
END $function$;

CREATE OR REPLACE FUNCTION public.pos_integrity_snapshot(_restaurant uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
 SELECT jsonb_build_object('version','lc-pos-integrity-v1','software','LC-CAISSE 1.0.0','capturedAt',statement_timestamp(),'restaurant',(SELECT jsonb_build_object('id',id,'name',name,'slug',slug,'address',address,'legal',legal) FROM public.restaurants WHERE id=_restaurant),'head',(SELECT to_jsonb(h) FROM public.pos_integrity_heads h WHERE restaurant_id=_restaurant),'receipts',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY sequence) FROM public.pos_fiscal_receipts r WHERE restaurant_id=_restaurant),'[]'::jsonb),'corrections',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY sequence) FROM public.pos_fiscal_corrections c WHERE restaurant_id=_restaurant),'[]'::jsonb),'closures',coalesce((SELECT jsonb_agg(to_jsonb(c) ORDER BY sequence) FROM public.pos_fiscal_closures c WHERE restaurant_id=_restaurant),'[]'::jsonb),'jet',coalesce((SELECT jsonb_agg(to_jsonb(j) ORDER BY sequence) FROM public.pos_jet j WHERE restaurant_id=_restaurant),'[]'::jsonb),'sessions',coalesce((SELECT jsonb_agg(to_jsonb(s) ORDER BY opened_at,id) FROM public.pos_sessions s WHERE restaurant_id=_restaurant),'[]'::jsonb),'cashEvents',coalesce((SELECT jsonb_agg(to_jsonb(e) ORDER BY created_at,id) FROM public.pos_cash_events e WHERE restaurant_id=_restaurant),'[]'::jsonb),'legacyReceipts',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'number',pos_receipt_number,'createdAt',created_at,'sessionId',pos_session_id,'items',items,'subtotal',subtotal,'total',total,'discount',discount,'vat',pos_vat,'payments',pos_payments,'status',status) ORDER BY pos_receipt_number) FROM public.orders WHERE restaurant_id=_restaurant AND source='pos' AND pos_fiscal_hash IS NULL),'[]'::jsonb))
$function$;

REVOKE ALL ON FUNCTION public.pos_issue_correction(uuid,uuid,text), public.pos_close_period(uuid,text,text), public.pos_run_due_closures() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pos_issue_correction(uuid,uuid,text), public.pos_close_period(uuid,text,text), public.pos_run_due_closures() TO service_role;

SELECT public.cron_unschedule_if_exists('pos-fiscal-closures');
SELECT cron.schedule('pos-fiscal-closures', '15 2 * * *', 'SELECT public.pos_run_due_closures()');