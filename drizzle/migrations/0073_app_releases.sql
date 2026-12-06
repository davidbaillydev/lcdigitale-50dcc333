CREATE TABLE public.app_releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  app_key text NOT NULL CHECK (app_key IN ('caisse','cuisine','borne','livreur','display')),
  version text NOT NULL CHECK (char_length(version) BETWEEN 1 AND 30),
  notes text NOT NULL DEFAULT '' CHECK (char_length(notes) <= 2000),
  storage_path text NOT NULL,
  size_bytes bigint NOT NULL DEFAULT 0,
  published boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_releases TO authenticated;
GRANT ALL ON public.app_releases TO service_role;
ALTER TABLE public.app_releases ENABLE ROW LEVEL SECURITY;
CREATE INDEX app_releases_app_idx ON public.app_releases (app_key, created_at DESC);
CREATE POLICY "Agency manages app releases" ON public.app_releases FOR ALL TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Agency uploads app files" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'app-releases' AND (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Agency reads app files" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'app-releases' AND (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Agency deletes app files" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'app-releases' AND (select public.has_role((select auth.uid()), 'admin')));