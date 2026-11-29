CREATE FUNCTION public.cron_unschedule_if_exists(_job_name text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  BEGIN
    PERFORM cron.unschedule(_job_name);
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE 'could not find valid entry for job%' THEN RAISE; END IF;
  END;
END $$;
REVOKE ALL ON FUNCTION public.cron_unschedule_if_exists(text) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.unschedule_order_expiration(_order_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  PERFORM public.cron_unschedule_if_exists('expire-order-' || _order_id::text);
  PERFORM public.cron_unschedule_if_exists('expire-order-retry5-' || _order_id::text);
  PERFORM public.cron_unschedule_if_exists('expire-order-retry15-' || _order_id::text);
END $$;
REVOKE ALL ON FUNCTION public.unschedule_order_expiration(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.expire_order_at_deadline(_order_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE _already_missed boolean;
BEGIN
  UPDATE public.orders
  SET status = 'cancelled', missed_at = now()
  WHERE id = _order_id
    AND mode = 'delivery' AND status = 'new' AND missed_at IS NULL
    AND missed_processed_at IS NULL
    AND accept_deadline IS NOT NULL AND accept_deadline <= now()
    AND NOT COALESCE(is_test, false)
    AND source IN ('web', 'embed', 'facebook', 'link');

  IF NOT FOUND THEN
    SELECT true INTO _already_missed
    FROM public.orders
    WHERE id = _order_id AND mode = 'delivery' AND status = 'cancelled'
      AND missed_at IS NOT NULL AND missed_processed_at IS NULL;
    IF COALESCE(_already_missed, false) THEN
      PERFORM public.notify_order_expiration(_order_id);
    END IF;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.expire_order_at_deadline(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.schedule_order_expiration(_order_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  _deadline timestamptz;
  _run_at timestamptz;
  _cron_time timestamp;
  _offset integer;
  _suffix text;
  _job_name text;
  _expression text;
  _command text;
BEGIN
  PERFORM public.unschedule_order_expiration(_order_id);
  SELECT accept_deadline INTO _deadline
  FROM public.orders
  WHERE id = _order_id
    AND mode = 'delivery' AND status = 'new' AND missed_at IS NULL
    AND missed_processed_at IS NULL AND accept_deadline IS NOT NULL
    AND NOT COALESCE(is_test, false)
    AND source IN ('web', 'embed', 'facebook', 'link')
  FOR UPDATE;

  IF _deadline IS NULL THEN
    DELETE FROM public.order_expiration_jobs WHERE order_id = _order_id;
    RETURN;
  END IF;

  INSERT INTO public.order_expiration_jobs(order_id, accept_deadline)
  VALUES (_order_id, _deadline)
  ON CONFLICT (order_id) DO UPDATE
  SET accept_deadline = EXCLUDED.accept_deadline, token = gen_random_uuid();

  FOREACH _offset IN ARRAY ARRAY[0, 5, 15] LOOP
    _run_at := _deadline + make_interval(mins => _offset);
    _suffix := CASE _offset WHEN 0 THEN '' ELSE 'retry' || _offset::text || '-' END;
    _job_name := 'expire-order-' || _suffix || _order_id::text;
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
    PERFORM public.expire_order_at_deadline(%1$L::uuid);
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  PERFORM public.cron_unschedule_if_exists(%3$L);
END
$job$;
$cmd$, _order_id::text, _run_at, _job_name);
    PERFORM cron.schedule(_job_name, _expression, _command);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.schedule_order_expiration(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.schedule_order_expiration_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    PERFORM public.unschedule_order_expiration(OLD.id);
    DELETE FROM public.order_expiration_jobs WHERE order_id = OLD.id;
    RETURN OLD;
  END IF;
  IF NEW.missed_at IS NOT NULL AND NEW.missed_processed_at IS NULL THEN
    RETURN NEW;
  END IF;
  PERFORM public.schedule_order_expiration(NEW.id);
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.schedule_order_expiration_trigger() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER orders_schedule_expiration
AFTER INSERT OR UPDATE OF status, mode, accept_deadline, missed_at, missed_processed_at, is_test, source ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.schedule_order_expiration_trigger();
CREATE TRIGGER orders_unschedule_expiration
AFTER DELETE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.schedule_order_expiration_trigger();

SELECT public.schedule_order_expiration(id)
FROM public.orders
WHERE mode = 'delivery' AND status = 'new' AND missed_at IS NULL
  AND missed_processed_at IS NULL AND accept_deadline IS NOT NULL
  AND NOT COALESCE(is_test, false) AND source IN ('web', 'embed', 'facebook', 'link');

COMMENT ON FUNCTION public.schedule_order_expiration(uuid) IS 'Schedules exact per-delivery SQL deadline with bounded +5/+15 minute finalization retries; no permanent polling.';