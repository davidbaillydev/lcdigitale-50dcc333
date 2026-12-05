REVOKE ALL PRIVILEGES ON TABLE public.reservations FROM PUBLIC, anon, authenticated;
REVOKE SELECT (id,restaurant_id,customer_name,phone,email,party_size,starts_at,notes,status,no_show_fee,stripe_customer,setup_intent,payment_method,charged_amount,charge_ref,created_at,updated_at), INSERT (id,restaurant_id,customer_name,phone,email,party_size,starts_at,notes,status,no_show_fee,stripe_customer,setup_intent,payment_method,charged_amount,charge_ref,created_at,updated_at), UPDATE (id,restaurant_id,customer_name,phone,email,party_size,starts_at,notes,status,no_show_fee,stripe_customer,setup_intent,payment_method,charged_amount,charge_ref,created_at,updated_at), REFERENCES (id,restaurant_id,customer_name,phone,email,party_size,starts_at,notes,status,no_show_fee,stripe_customer,setup_intent,payment_method,charged_amount,charge_ref,created_at,updated_at) ON public.reservations FROM PUBLIC, anon, authenticated;
GRANT SELECT (id,restaurant_id,customer_name,phone,email,party_size,starts_at,notes,status,no_show_fee,charged_amount,created_at,updated_at) ON public.reservations TO authenticated;
GRANT ALL ON public.reservations TO service_role;
DROP POLICY IF EXISTS "Staff update reservations" ON public.reservations;
-- Preserve the existing restaurant-scoped SELECT policy and all existing reservation statuses.
CREATE OR REPLACE FUNCTION public.lock_reservation_fee()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF (NEW.no_show_fee IS DISTINCT FROM OLD.no_show_fee OR NEW.stripe_customer IS DISTINCT FROM OLD.stripe_customer OR NEW.setup_intent IS DISTINCT FROM OLD.setup_intent OR NEW.payment_method IS DISTINCT FROM OLD.payment_method OR NEW.charged_amount IS DISTINCT FROM OLD.charged_amount OR NEW.charge_ref IS DISTINCT FROM OLD.charge_ref OR NEW.restaurant_id IS DISTINCT FROM OLD.restaurant_id OR NEW.status IS DISTINCT FROM OLD.status)
 AND coalesce(auth.role(),'') <> 'service_role' AND current_user NOT IN ('postgres','service_role','supabase_admin') THEN
 RAISE EXCEPTION 'Réservation protégée : utilisez une action serveur autorisée' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TABLE public.reservation_charge_attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), reservation_id uuid NOT NULL UNIQUE REFERENCES public.reservations(id) ON DELETE RESTRICT,
 restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE RESTRICT, actor_id uuid NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','processing','succeeded','failed','uncertain')),
 idempotency_key text NOT NULL UNIQUE, amount_minor integer NOT NULL CHECK (amount_minor>0 AND amount_minor<=20000),
 currency text NOT NULL CHECK (currency='eur'), stripe_customer text NOT NULL, payment_method text NOT NULL,
 provider_fingerprint text NOT NULL CHECK (provider_fingerprint ~ '^[a-f0-9]{64}$'), payment_intent text UNIQUE,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(), finished_at timestamptz,
 CHECK (state <> 'succeeded' OR payment_intent IS NOT NULL)
);
GRANT ALL ON public.reservation_charge_attempts TO service_role;
ALTER TABLE public.reservation_charge_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reservation_charge_attempts FROM PUBLIC, anon, authenticated;
CREATE INDEX reservation_charge_attempts_restaurant_idx ON public.reservation_charge_attempts(restaurant_id);
COMMENT ON TABLE public.reservation_charge_attempts IS 'One lifetime attempt per reservation. Uncertain results never permit another PaymentIntent creation; reconcile the existing intent only.';
CREATE FUNCTION public.lock_reservation_charge_attempt()
RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Historique de prélèvement immuable'; END IF;
 IF NEW.id IS DISTINCT FROM OLD.id OR NEW.reservation_id IS DISTINCT FROM OLD.reservation_id OR NEW.restaurant_id IS DISTINCT FROM OLD.restaurant_id OR NEW.actor_id IS DISTINCT FROM OLD.actor_id OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key OR NEW.amount_minor IS DISTINCT FROM OLD.amount_minor OR NEW.currency IS DISTINCT FROM OLD.currency OR NEW.stripe_customer IS DISTINCT FROM OLD.stripe_customer OR NEW.payment_method IS DISTINCT FROM OLD.payment_method OR NEW.provider_fingerprint IS DISTINCT FROM OLD.provider_fingerprint OR NEW.created_at IS DISTINCT FROM OLD.created_at OR (OLD.payment_intent IS NOT NULL AND NEW.payment_intent IS DISTINCT FROM OLD.payment_intent) OR (OLD.state='succeeded' AND NEW.state <> 'succeeded') THEN RAISE EXCEPTION 'Identité, montant et résultat réussi du prélèvement immuables'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER lock_reservation_charge_attempt BEFORE UPDATE OR DELETE ON public.reservation_charge_attempts FOR EACH ROW EXECUTE FUNCTION public.lock_reservation_charge_attempt();
CREATE FUNCTION public.change_reservation_status(_reservation_id uuid, _actor_id uuid, _status text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM public.reservations WHERE id=_reservation_id FOR UPDATE;
 IF NOT FOUND OR _actor_id IS NULL OR NOT public.can_access_restaurant(_actor_id,r.restaurant_id) OR NOT public.is_restaurant_manager(_actor_id,r.restaurant_id) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE='42501'; END IF;
 IF _status NOT IN ('seated','cancelled') OR _status IS NULL OR r.status <> 'confirmed' THEN RAISE EXCEPTION 'Transition refusée'; END IF;
 IF EXISTS (SELECT 1 FROM public.reservation_charge_attempts WHERE reservation_id=r.id) THEN RAISE EXCEPTION 'Un prélèvement a été engagé ; rapprochement nécessaire'; END IF;
 UPDATE public.reservations SET status=_status WHERE id=r.id;
END $$;
REVOKE ALL ON FUNCTION public.change_reservation_status(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.change_reservation_status(uuid,uuid,text) TO service_role;
CREATE FUNCTION public.claim_reservation_charge(_reservation_id uuid, _actor_id uuid, _provider_fingerprint text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r record; a record; aid uuid; cfg jsonb;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE='42501'; END IF;
 SELECT * INTO r FROM public.reservations WHERE id=_reservation_id FOR UPDATE;
 IF NOT FOUND OR _actor_id IS NULL OR NOT public.can_access_restaurant(_actor_id,r.restaurant_id) OR NOT public.is_restaurant_manager(_actor_id,r.restaurant_id) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.reservation_charge_attempts WHERE reservation_id=r.id FOR UPDATE;
 IF FOUND THEN RETURN jsonb_build_object('created',false,'attempt',to_jsonb(a),'charged',coalesce(r.charged_amount,0)); END IF;
 IF r.status='no_show' THEN RETURN jsonb_build_object('created',false,'attempt',null,'charged',coalesce(r.charged_amount,0)); END IF;
 IF r.status <> 'confirmed' OR r.starts_at>clock_timestamp() OR r.charge_ref IS NOT NULL OR coalesce(r.charged_amount,0)>0 THEN RAISE EXCEPTION 'Réservation non éligible'; END IF;
 IF r.no_show_fee=0 THEN UPDATE public.reservations SET status='no_show' WHERE id=r.id; RETURN jsonb_build_object('created',false,'attempt',null,'charged',0); END IF;
 SELECT config INTO cfg FROM public.restaurants WHERE id=r.restaurant_id;
 IF r.no_show_fee<0 OR r.no_show_fee>200 OR r.no_show_fee*100 <> round(r.no_show_fee*100) OR r.stripe_customer IS NULL OR r.payment_method IS NULL OR coalesce(cfg->>'currency','EUR') <> 'EUR' OR _provider_fingerprint IS NULL OR _provider_fingerprint !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Garantie bancaire indisponible'; END IF;
 aid:=gen_random_uuid();
 INSERT INTO public.reservation_charge_attempts(id,reservation_id,restaurant_id,actor_id,state,idempotency_key,amount_minor,currency,stripe_customer,payment_method,provider_fingerprint)
 VALUES(aid,r.id,r.restaurant_id,_actor_id,'processing','reservation-no-show-'||aid::text,(r.no_show_fee*100)::integer,'eur',r.stripe_customer,r.payment_method,_provider_fingerprint) RETURNING * INTO a;
 RETURN jsonb_build_object('created',true,'attempt',to_jsonb(a),'charged',0);
END $$;
REVOKE ALL ON FUNCTION public.claim_reservation_charge(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_reservation_charge(uuid,uuid,text) TO service_role;
CREATE FUNCTION public.finish_reservation_charge(_attempt_id uuid, _actor_id uuid, _state text, _payment_intent text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a record; r record; rid uuid;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE='42501'; END IF;
 SELECT reservation_id INTO rid FROM public.reservation_charge_attempts WHERE id=_attempt_id;
 SELECT * INTO r FROM public.reservations WHERE id=rid FOR UPDATE;
 IF NOT FOUND OR _actor_id IS NULL OR NOT public.can_access_restaurant(_actor_id,r.restaurant_id) OR NOT public.is_restaurant_manager(_actor_id,r.restaurant_id) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.reservation_charge_attempts WHERE id=_attempt_id FOR UPDATE;
 IF _state IS NULL OR _state NOT IN ('succeeded','failed','uncertain') OR (_payment_intent IS NOT NULL AND _payment_intent !~ '^pi_[A-Za-z0-9]+$') OR (_state IN ('succeeded','failed') AND _payment_intent IS NULL) OR (a.payment_intent IS NOT NULL AND a.payment_intent IS DISTINCT FROM _payment_intent) THEN RAISE EXCEPTION 'Résultat bancaire invalide'; END IF;
 IF a.state='succeeded' THEN IF _state='succeeded' AND a.payment_intent=_payment_intent THEN RETURN; END IF; RAISE EXCEPTION 'Prélèvement déjà réussi'; END IF;
 IF r.status <> 'confirmed' THEN RAISE EXCEPTION 'Réservation modifiée : rapprochement nécessaire'; END IF;
 UPDATE public.reservation_charge_attempts SET state=_state,payment_intent=coalesce(_payment_intent,payment_intent),updated_at=clock_timestamp(),finished_at=CASE WHEN _state IN ('succeeded','failed') THEN clock_timestamp() ELSE NULL END WHERE id=a.id;
 IF _state='succeeded' THEN UPDATE public.reservations SET status='no_show',charged_amount=a.amount_minor::numeric/100,charge_ref=_payment_intent WHERE id=r.id; END IF;
END $$;
REVOKE ALL ON FUNCTION public.finish_reservation_charge(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finish_reservation_charge(uuid,uuid,text,text) TO service_role;