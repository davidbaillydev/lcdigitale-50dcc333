CREATE OR REPLACE FUNCTION public.expire_order_at_deadline(_order_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE _already_missed boolean;
BEGIN
  UPDATE public.orders
  SET status = 'cancelled', missed_at = clock_timestamp()
  WHERE id = _order_id
    AND mode = 'delivery' AND status = 'new' AND missed_at IS NULL
    AND missed_processed_at IS NULL
    AND accept_deadline IS NOT NULL AND accept_deadline <= clock_timestamp()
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

CREATE OR REPLACE FUNCTION public.resume_order_availability_at(_restaurant_id uuid, _resume_at timestamptz)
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
    AND (config->>'ordersResumeAt')::timestamptz <= clock_timestamp();
  GET DIAGNOSTICS _affected = ROW_COUNT;
  PERFORM set_config('app.auto_resume_orders', 'false', true);
  RETURN _affected;
END $$;
REVOKE ALL ON FUNCTION public.resume_order_availability_at(uuid, timestamptz) FROM PUBLIC, anon, authenticated;