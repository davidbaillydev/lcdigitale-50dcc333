CREATE FUNCTION public.resume_order_availability_at(_restaurant_id uuid, _resume_at timestamptz)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE _affected integer;
BEGIN
  PERFORM set_config('app.auto_resume_orders', 'true', true);
  UPDATE public.restaurants
  SET config = jsonb_set(config, '{ordersPaused}', 'false'::jsonb)
  WHERE id = _restaurant_id
    AND config->>'ordersPaused' = 'true'
    AND config ? 'ordersResumeAt'
    AND (config->>'ordersResumeAt')::timestamptz = _resume_at
    AND (config->>'ordersResumeAt')::timestamptz <= now();
  GET DIAGNOSTICS _affected = ROW_COUNT;
  PERFORM set_config('app.auto_resume_orders', 'false', true);
  RETURN _affected;
END $$;
REVOKE ALL ON FUNCTION public.resume_order_availability_at(uuid, timestamptz) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.unschedule_order_availability_resume(_restaurant_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  PERFORM public.cron_unschedule_if_exists('resume-orders-' || _restaurant_id::text);
  PERFORM public.cron_unschedule_if_exists('resume-orders-retry5-' || _restaurant_id::text);
END $$;
REVOKE ALL ON FUNCTION public.unschedule_order_availability_resume(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.schedule_order_availability_resume(_restaurant_id uuid, _resume_at timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  _run_at timestamptz;
  _cron_time timestamp;
  _offset integer;
  _suffix text;
  _job_name text;
  _expression text;
  _command text;
BEGIN
  PERFORM public.unschedule_order_availability_resume(_restaurant_id);
  FOREACH _offset IN ARRAY ARRAY[0, 5] LOOP
    _run_at := _resume_at + make_interval(mins => _offset);
    _suffix := CASE _offset WHEN 0 THEN '' ELSE 'retry5-' END;
    _job_name := 'resume-orders-' || _suffix || _restaurant_id::text;
    _cron_time := date_trunc('minute', _run_at AT TIME ZONE 'UTC');
    IF _run_at < now() + interval '65 seconds' THEN
      _cron_time := date_trunc('minute', (now() + interval '65 seconds') AT TIME ZONE 'UTC');
    END IF;
    _expression := format('%s %s %s %s *',
      extract(minute FROM _cron_time)::integer,
      extract(hour FROM _cron_time)::integer,
      extract(day FROM _cron_time)::integer,
      extract(month FROM _cron_time)::integer
    );
    _command := format($cmd$
DO $job$
DECLARE _delay double precision;
BEGIN
  _delay := GREATEST(0, EXTRACT(EPOCH FROM (%2$L::timestamptz - now())));
  PERFORM pg_sleep(_delay);
  BEGIN
    PERFORM public.resume_order_availability_at(%1$L::uuid, %2$L::timestamptz);
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  PERFORM public.cron_unschedule_if_exists(%3$L);
END
$job$;
$cmd$, _restaurant_id::text, _run_at, _job_name);
    PERFORM cron.schedule(_job_name, _expression, _command);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.schedule_order_availability_resume(uuid, timestamptz) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.audit_order_availability()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE was_paused boolean := COALESCE((OLD.config->>'ordersPaused')::boolean,false); is_paused boolean := COALESCE((NEW.config->>'ordersPaused')::boolean,false); deadline timestamptz; actor uuid := auth.uid(); email text; automatic boolean := COALESCE(current_setting('app.auto_resume_orders',true),'') = 'true';
BEGIN
 IF was_paused = is_paused THEN
  IF is_paused AND OLD.config ? 'ordersResumeAt' THEN NEW.config := jsonb_set(NEW.config, '{ordersResumeAt}', OLD.config->'ordersResumeAt'); ELSE NEW.config := NEW.config - 'ordersResumeAt'; END IF;
  RETURN NEW;
 END IF;
 IF actor IS NOT NULL THEN SELECT u.email INTO email FROM auth.users u WHERE u.id = actor; END IF;
 IF is_paused THEN deadline := public.next_order_service(NEW.opening,now()); NEW.config := jsonb_set(NEW.config,'{ordersResumeAt}',to_jsonb(deadline)); ELSE NEW.config := NEW.config - 'ordersResumeAt'; END IF;
 INSERT INTO public.restaurant_order_availability_audit(restaurant_id,action,actor_user_id,actor_email,resume_at) VALUES(NEW.id,CASE WHEN is_paused THEN 'suspended' WHEN automatic THEN 'auto_resumed' ELSE 'resumed' END,actor,email,deadline);
 IF is_paused THEN
  PERFORM public.schedule_order_availability_resume(NEW.id, deadline);
 ELSE
  PERFORM public.unschedule_order_availability_resume(NEW.id);
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.audit_order_availability() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.unschedule_order_availability_resume_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  PERFORM public.unschedule_order_availability_resume(OLD.id);
  RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION public.unschedule_order_availability_resume_trigger() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER restaurants_unschedule_order_resume
AFTER DELETE ON public.restaurants
FOR EACH ROW EXECUTE FUNCTION public.unschedule_order_availability_resume_trigger();

SELECT public.cron_unschedule_if_exists('resume-order-availability');
SELECT public.schedule_order_availability_resume(id, (config->>'ordersResumeAt')::timestamptz)
FROM public.restaurants
WHERE config->>'ordersPaused' = 'true' AND config ? 'ordersResumeAt';

COMMENT ON FUNCTION public.schedule_order_availability_resume(uuid, timestamptz) IS 'Schedules the next-service resume only for a paused restaurant, with one +5 minute retry.';