CREATE TABLE public.pos_vault_copies (
  archive_id uuid PRIMARY KEY REFERENCES public.pos_fiscal_archives(id),
  restaurant_id uuid NOT NULL,
  object_key text NOT NULL,
  seal_key text NOT NULL,
  hash text NOT NULL,
  retain_until timestamptz NOT NULL,
  synced_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.pos_vault_copies TO authenticated;
GRANT ALL ON public.pos_vault_copies TO service_role;
ALTER TABLE public.pos_vault_copies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Agency reads vault copies" ON public.pos_vault_copies FOR SELECT TO authenticated
USING ((SELECT public.has_role((SELECT auth.uid()), 'admin')));
CREATE INDEX pos_vault_copies_restaurant_idx ON public.pos_vault_copies(restaurant_id);