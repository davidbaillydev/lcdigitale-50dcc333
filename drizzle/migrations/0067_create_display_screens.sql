CREATE TABLE public.display_screens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  name text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  theme text NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark','light')),
  promo_text text NOT NULL DEFAULT '',
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX display_screens_restaurant_idx ON public.display_screens (restaurant_id, created_at DESC);
GRANT SELECT ON public.display_screens TO authenticated;
GRANT ALL ON public.display_screens TO service_role;
ALTER TABLE public.display_screens ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read display screens" ON public.display_screens FOR SELECT TO authenticated
  USING ((select public.can_access_restaurant((select auth.uid()), restaurant_id)));