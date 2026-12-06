CREATE OR REPLACE FUNCTION public.guard_order_financial_snapshot()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $function$
BEGIN
 IF auth.role()='authenticated' AND (
 NEW.restaurant_id IS DISTINCT FROM OLD.restaurant_id OR NEW.items IS DISTINCT FROM OLD.items OR NEW.subtotal IS DISTINCT FROM OLD.subtotal OR NEW.total IS DISTINCT FROM OLD.total OR NEW.discount IS DISTINCT FROM OLD.discount OR NEW.delivery_fee IS DISTINCT FROM OLD.delivery_fee OR NEW.service_fee IS DISTINCT FROM OLD.service_fee OR NEW.loyalty_discount IS DISTINCT FROM OLD.loyalty_discount OR NEW.currency IS DISTINCT FROM OLD.currency OR NEW.pos_discount IS DISTINCT FROM OLD.pos_discount OR NEW.pos_payments IS DISTINCT FROM OLD.pos_payments OR NEW.pos_tender IS DISTINCT FROM OLD.pos_tender OR NEW.pos_vat IS DISTINCT FROM OLD.pos_vat OR NEW.payment_status IS DISTINCT FROM OLD.payment_status OR NEW.payment_method IS DISTINCT FROM OLD.payment_method OR NEW.source IS DISTINCT FROM OLD.source
 ) THEN RAISE EXCEPTION 'Montants et règlement de la commande immuables'; END IF;
 RETURN NEW;
END; $function$;