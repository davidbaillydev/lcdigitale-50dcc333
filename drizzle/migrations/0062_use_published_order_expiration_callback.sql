CREATE OR REPLACE FUNCTION public.notify_order_expiration(_order_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE _token uuid;
BEGIN
  SELECT token INTO _token FROM public.order_expiration_jobs WHERE order_id = _order_id;
  IF _token IS NULL THEN RETURN; END IF;
  BEGIN
    PERFORM net.http_post(
      url := 'https://project--ef4b1d64-ea31-491e-adcc-0d022b6d298c.lovable.app/api/public/jobs/expire-order',
      headers := '{"Content-Type":"application/json"}'::jsonb,
      body := jsonb_build_object('orderId', _order_id, 'token', _token),
      timeout_milliseconds := 5000
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE LOG 'Order expiration callback could not be queued for %', _order_id;
  END;
END $$;
REVOKE ALL ON FUNCTION public.notify_order_expiration(uuid) FROM PUBLIC, anon, authenticated;