ALTER TABLE public.orders ADD COLUMN invoice_code text NOT NULL DEFAULT translate(encode(extensions.gen_random_bytes(12), 'base64'), '+/', '-_');
CREATE UNIQUE INDEX orders_invoice_code_idx ON public.orders (invoice_code);
ALTER TABLE public.orders ADD COLUMN invoice_link_email_at timestamptz;
COMMENT ON COLUMN public.orders.invoice_code IS 'Code secret imprimé en QR sur le ticket : donne accès à la facture de cette commande uniquement.';

CREATE TABLE public.invoice_agent_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  last_run_at timestamptz,
  last_run_report jsonb
);
INSERT INTO public.invoice_agent_settings (id) VALUES (true);
GRANT SELECT ON public.invoice_agent_settings TO authenticated;
GRANT ALL ON public.invoice_agent_settings TO service_role;
ALTER TABLE public.invoice_agent_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Agency reads invoice agent settings" ON public.invoice_agent_settings FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));

CREATE TABLE public.invoice_agent_mailboxes (
  address text PRIMARY KEY CHECK (address = lower(address) AND address ~ '^[^@\s]+@[^@\s]+\.[a-z]{2,}$'),
  restaurant_id uuid REFERENCES public.restaurants(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.invoice_agent_mailboxes (address) VALUES ('contact@lcdigitale.fr');
GRANT SELECT ON public.invoice_agent_mailboxes TO authenticated;
GRANT ALL ON public.invoice_agent_mailboxes TO service_role;
ALTER TABLE public.invoice_agent_mailboxes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Agency reads invoice agent mailboxes" ON public.invoice_agent_mailboxes FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));

CREATE TABLE public.invoice_agent_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gmail_message_id text NOT NULL UNIQUE,
  thread_id text NOT NULL,
  mailbox text NOT NULL DEFAULT '',
  from_email text NOT NULL DEFAULT '',
  from_name text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT '',
  snippet text NOT NULL DEFAULT '',
  received_at timestamptz,
  category text NOT NULL DEFAULT 'other',
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing','replying','replied','uncertain','pending','ignored','duplicate','resolved')),
  reason text NOT NULL DEFAULT '',
  restaurant_id uuid REFERENCES public.restaurants(id) ON DELETE SET NULL,
  order_ids uuid[] NOT NULL DEFAULT '{}',
  replied_at timestamptz,
  resolved_at timestamptz,
  resolved_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invoice_agent_messages_status_idx ON public.invoice_agent_messages (status, created_at DESC);
CREATE INDEX invoice_agent_messages_from_idx ON public.invoice_agent_messages (from_email, created_at DESC);
-- Une seule réponse automatique par conversation, même si deux passages se croisent.
CREATE UNIQUE INDEX invoice_agent_one_reply_per_thread ON public.invoice_agent_messages (thread_id) WHERE status IN ('replying','replied','uncertain');
GRANT SELECT ON public.invoice_agent_messages TO authenticated;
GRANT ALL ON public.invoice_agent_messages TO service_role;
ALTER TABLE public.invoice_agent_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Agency reads invoice agent messages" ON public.invoice_agent_messages FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));