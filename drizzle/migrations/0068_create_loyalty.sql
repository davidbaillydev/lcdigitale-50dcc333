CREATE TABLE public.loyalty_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  phone_key text NOT NULL,
  name text,
  email text,
  balance integer NOT NULL DEFAULT 0 CHECK (balance >= 0),
  card_token_hash text UNIQUE,
  consent_at timestamptz NOT NULL DEFAULT now(),
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (restaurant_id, phone_key)
);
GRANT SELECT ON public.loyalty_accounts TO authenticated;
GRANT ALL ON public.loyalty_accounts TO service_role;
ALTER TABLE public.loyalty_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read loyalty accounts" ON public.loyalty_accounts FOR SELECT TO authenticated
  USING ((select public.can_access_restaurant((select auth.uid()), restaurant_id)));

CREATE TABLE public.loyalty_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.loyalty_accounts(id) ON DELETE CASCADE,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  order_id uuid,
  kind text NOT NULL CHECK (kind IN ('earn','redeem','reverse','refund_redeem','expire','adjust')),
  ref text NOT NULL DEFAULT '',
  points integer NOT NULL,
  note text NOT NULL DEFAULT '',
  actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX loyalty_ledger_once ON public.loyalty_ledger (order_id, kind, ref) WHERE order_id IS NOT NULL;
CREATE INDEX loyalty_ledger_account_idx ON public.loyalty_ledger (account_id, created_at DESC);
CREATE INDEX loyalty_ledger_restaurant_idx ON public.loyalty_ledger (restaurant_id, created_at DESC);
GRANT SELECT ON public.loyalty_ledger TO authenticated;
GRANT ALL ON public.loyalty_ledger TO service_role;
ALTER TABLE public.loyalty_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read loyalty ledger" ON public.loyalty_ledger FOR SELECT TO authenticated
  USING ((select public.can_access_restaurant((select auth.uid()), restaurant_id)));
CREATE OR REPLACE FUNCTION public.reject_loyalty_ledger_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'loyalty ledger is append-only'; END $$;
CREATE TRIGGER loyalty_ledger_immutable BEFORE UPDATE ON public.loyalty_ledger FOR EACH ROW EXECUTE FUNCTION public.reject_loyalty_ledger_mutation();

ALTER TABLE public.orders
  ADD COLUMN loyalty_account_id uuid REFERENCES public.loyalty_accounts(id) ON DELETE SET NULL,
  ADD COLUMN loyalty_points_used integer NOT NULL DEFAULT 0,
  ADD COLUMN loyalty_discount numeric NOT NULL DEFAULT 0;
CREATE INDEX orders_loyalty_account_idx ON public.orders (loyalty_account_id) WHERE loyalty_account_id IS NOT NULL;

-- Applique un mouvement une seule fois ; retourne les points réellement appliqués.
CREATE OR REPLACE FUNCTION public.loyalty_apply(_account uuid, _order uuid, _kind text, _points integer, _ref text, _note text, _actor uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a record; p integer := _points; n integer;
BEGIN
  SELECT * INTO a FROM loyalty_accounts WHERE id = _account FOR UPDATE;
  IF NOT FOUND OR p = 0 THEN RETURN 0; END IF;
  IF p < 0 AND _kind <> 'redeem' THEN p := -LEAST(-p, a.balance); END IF;
  IF p < 0 AND a.balance + p < 0 THEN RAISE EXCEPTION 'Solde fidélité insuffisant'; END IF;
  IF p = 0 THEN RETURN 0; END IF;
  INSERT INTO loyalty_ledger (account_id, restaurant_id, order_id, kind, ref, points, note, actor_id)
  VALUES (_account, a.restaurant_id, _order, _kind, coalesce(_ref,''), p, coalesce(_note,''), _actor)
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RETURN 0; END IF;
  UPDATE loyalty_accounts SET balance = balance + p,
    last_activity_at = CASE WHEN _kind IN ('earn','redeem','adjust') THEN now() ELSE last_activity_at END
  WHERE id = _account;
  RETURN p;
END $$;
REVOKE EXECUTE ON FUNCTION public.loyalty_apply(uuid, uuid, text, integer, text, text, uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.loyalty_apply(uuid, uuid, text, integer, text, text, uuid) TO service_role;

-- Débit atomique avant insertion de la commande (échec = commande refusée).
CREATE OR REPLACE FUNCTION public.orders_loyalty_redeem() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.loyalty_points_used > 0 THEN
    IF NEW.loyalty_account_id IS NULL OR NEW.is_test THEN RAISE EXCEPTION 'Carte fidélité invalide'; END IF;
    PERFORM 1 FROM loyalty_accounts WHERE id = NEW.loyalty_account_id AND restaurant_id = NEW.restaurant_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Carte fidélité invalide'; END IF;
    PERFORM loyalty_apply(NEW.loyalty_account_id, NEW.id, 'redeem', -NEW.loyalty_points_used, 'order', '', NULL);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER orders_loyalty_redeem BEFORE INSERT ON public.orders FOR EACH ROW EXECUTE FUNCTION public.orders_loyalty_redeem();

CREATE OR REPLACE FUNCTION public.orders_loyalty_events() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r record; acc uuid; k text; earned integer; pts integer;
BEGIN
  IF NEW.is_test THEN RETURN NEW; END IF;
  SELECT config, enabled_features INTO r FROM restaurants WHERE id = NEW.restaurant_id;
  acc := NEW.loyalty_account_id;
  IF acc IS NULL THEN
    k := right(regexp_replace(coalesce(NEW.phone,''), '\D', '', 'g'), 9);
    IF length(k) = 9 THEN SELECT id INTO acc FROM loyalty_accounts WHERE restaurant_id = NEW.restaurant_id AND phone_key = k; END IF;
  END IF;
  IF acc IS NULL THEN RETURN NEW; END IF;
  IF NEW.status = 'cancelled' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'cancelled') THEN
    SELECT coalesce(sum(points),0) INTO earned FROM loyalty_ledger WHERE order_id = NEW.id AND kind = 'earn';
    IF earned > 0 THEN PERFORM loyalty_apply(acc, NEW.id, 'reverse', -earned, 'cancel', 'Commande annulée', NULL); END IF;
    IF NEW.loyalty_points_used > 0 THEN PERFORM loyalty_apply(NEW.loyalty_account_id, NEW.id, 'refund_redeem', NEW.loyalty_points_used, 'cancel', 'Commande annulée', NULL); END IF;
    RETURN NEW;
  END IF;
  IF NEW.payment_status = 'paid' AND NEW.status <> 'cancelled' AND coalesce(r.enabled_features->>'loyalty','') = 'true' THEN
    pts := floor(GREATEST(NEW.total - NEW.delivery_fee - NEW.service_fee, 0) * coalesce((r.config->'loyalty'->>'pointsPerEuro')::numeric, 1));
    IF pts > 0 THEN PERFORM loyalty_apply(acc, NEW.id, 'earn', pts, 'order', '', NULL); END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER orders_loyalty_events AFTER INSERT OR UPDATE OF payment_status, status, loyalty_account_id ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.orders_loyalty_events();

CREATE OR REPLACE FUNCTION public.refunds_loyalty_reverse() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e record; o record;
BEGIN
  SELECT account_id, sum(points)::integer AS pts INTO e FROM loyalty_ledger WHERE order_id = NEW.order_id AND kind = 'earn' GROUP BY account_id;
  IF e.account_id IS NULL OR e.pts <= 0 THEN RETURN NEW; END IF;
  SELECT total INTO o FROM orders WHERE id = NEW.order_id;
  IF o.total IS NULL OR o.total <= 0 THEN RETURN NEW; END IF;
  PERFORM loyalty_apply(e.account_id, NEW.order_id, 'reverse', -LEAST(e.pts, ceil(e.pts * NEW.amount / o.total))::integer, NEW.id::text, 'Remboursement', NULL);
  RETURN NEW;
END $$;
CREATE TRIGGER refunds_loyalty_reverse AFTER INSERT ON public.order_refunds FOR EACH ROW EXECUTE FUNCTION public.refunds_loyalty_reverse();

CREATE OR REPLACE FUNCTION public.loyalty_expire_inactive() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE a record; c integer := 0;
BEGIN
  FOR a IN SELECT la.id, la.balance FROM loyalty_accounts la JOIN restaurants r ON r.id = la.restaurant_id
    WHERE la.balance > 0 AND la.last_activity_at < now() - make_interval(months => coalesce((r.config->'loyalty'->>'expiryMonths')::int, 12))
  LOOP
    INSERT INTO loyalty_ledger (account_id, restaurant_id, kind, ref, points, note)
      SELECT a.id, restaurant_id, 'expire', to_char(now(),'YYYY-MM-DD'), -a.balance, 'Expiration après inactivité' FROM loyalty_accounts WHERE id = a.id;
    UPDATE loyalty_accounts SET balance = 0 WHERE id = a.id;
    c := c + 1;
  END LOOP;
  RETURN c;
END $$;
REVOKE EXECUTE ON FUNCTION public.loyalty_expire_inactive() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.orders_loyalty_redeem() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.orders_loyalty_events() FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.refunds_loyalty_reverse() FROM public, anon, authenticated;
SELECT cron.schedule('loyalty-expire-daily', '15 3 * * *', 'SELECT public.loyalty_expire_inactive()');