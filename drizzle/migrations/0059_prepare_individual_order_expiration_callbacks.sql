ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS missed_processed_at timestamptz;
UPDATE public.orders SET missed_processed_at = missed_at WHERE missed_at IS NOT NULL AND missed_processed_at IS NULL;
COMMENT ON COLUMN public.orders.missed_processed_at IS 'Set after missed-order payment handling and notifications; prevents duplicate finalization.';

CREATE TABLE public.order_expiration_jobs (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE CASCADE,
  token uuid NOT NULL DEFAULT gen_random_uuid(),
  accept_deadline timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.order_expiration_jobs TO service_role;
ALTER TABLE public.order_expiration_jobs ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.order_expiration_jobs IS 'Service-role only: per-order random callback tokens for exact delivery expiration; no anon or authenticated grants.';

CREATE FUNCTION public.notify_order_expiration(_order_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE _token uuid;
BEGIN
  SELECT token INTO _token FROM public.order_expiration_jobs WHERE order_id = _order_id;
  IF _token IS NULL THEN RETURN; END IF;
  BEGIN
    PERFORM net.http_post(
      url := 'https://project--ef4b1d64-ea31-491e-adcc-0d022b6d298c-dev.lovable.app/api/public/jobs/expire-order',
      headers := '{"Content-Type":"application/json"}'::jsonb,
      body := jsonb_build_object('orderId', _order_id, 'token', _token),
      timeout_milliseconds := 5000
    );
  EXCEPTION WHEN OTHERS THEN
    RAISE LOG 'Order expiration callback could not be queued for %', _order_id;
  END;
END $$;
REVOKE ALL ON FUNCTION public.notify_order_expiration(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.notify_order_expiration_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  IF NEW.mode = 'delivery' AND NEW.missed_at IS NOT NULL AND NEW.missed_processed_at IS NULL THEN
    PERFORM public.notify_order_expiration(NEW.id);
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.notify_order_expiration_trigger() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER orders_notify_expiration
AFTER INSERT OR UPDATE OF missed_at, missed_processed_at ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.notify_order_expiration_trigger();