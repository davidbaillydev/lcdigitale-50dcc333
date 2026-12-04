CREATE TABLE public.campaign_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  source_restaurant_id uuid REFERENCES public.restaurants(id) ON DELETE SET NULL,
  subject text NOT NULL,
  body text NOT NULL,
  offer jsonb NOT NULL,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.campaign_templates TO authenticated;
GRANT ALL ON public.campaign_templates TO service_role;
ALTER TABLE public.campaign_templates ENABLE ROW LEVEL SECURITY;
CREATE INDEX campaign_templates_source_idx ON public.campaign_templates (source_restaurant_id);
CREATE POLICY "Agency reads templates" ON public.campaign_templates FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Agency creates templates" ON public.campaign_templates FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin')) AND created_by = (select auth.uid()));
CREATE POLICY "Agency deletes templates" ON public.campaign_templates FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));