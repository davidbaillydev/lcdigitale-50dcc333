CREATE TABLE public.loyalty_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES public.loyalty_accounts(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX loyalty_cards_account_idx ON public.loyalty_cards (account_id);
GRANT ALL ON public.loyalty_cards TO service_role;
ALTER TABLE public.loyalty_cards ENABLE ROW LEVEL SECURITY;
INSERT INTO public.loyalty_cards (account_id, token_hash)
  SELECT id, card_token_hash FROM public.loyalty_accounts WHERE card_token_hash IS NOT NULL;
ALTER TABLE public.loyalty_accounts ADD COLUMN link_sent_at timestamptz;
COMMENT ON COLUMN public.loyalty_accounts.card_token_hash IS 'DEPRECATED: replaced by loyalty_cards';