CREATE TABLE public.customer_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL,
  required_feature text,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  published_at timestamptz,
  published_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_announcements_status_idx ON public.customer_announcements (status, published_at DESC);
GRANT SELECT ON public.customer_announcements TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_announcements TO authenticated;
GRANT ALL ON public.customer_announcements TO service_role;
ALTER TABLE public.customer_announcements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Visitors read published customer announcements" ON public.customer_announcements FOR SELECT TO anon
  USING (status = 'published');
CREATE POLICY "Signed-in users read published, agency reads all" ON public.customer_announcements FOR SELECT TO authenticated
  USING (status = 'published' OR (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Agency creates customer announcements" ON public.customer_announcements FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Agency updates customer announcements" ON public.customer_announcements FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Agency deletes customer announcements" ON public.customer_announcements FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));

CREATE TABLE public.customer_announcement_waves (
  announcement_id uuid NOT NULL REFERENCES public.customer_announcements(id) ON DELETE CASCADE,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  state text NOT NULL DEFAULT 'idle' CHECK (state IN ('idle','sending','uncertain')),
  sent integer NOT NULL DEFAULT 0,
  sent_emails text[] NOT NULL DEFAULT '{}',
  pending_emails text[] NOT NULL DEFAULT '{}',
  error text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (announcement_id, restaurant_id)
);
CREATE INDEX customer_announcement_waves_restaurant_idx ON public.customer_announcement_waves (restaurant_id);
GRANT ALL ON public.customer_announcement_waves TO service_role;
ALTER TABLE public.customer_announcement_waves ENABLE ROW LEVEL SECURITY;

INSERT INTO public.customer_announcements (title, body, required_feature) VALUES
 ('Votre cagnotte s''utilise désormais par carte bancaire', 'Vous continuez de gagner des points à chaque commande payée, quel que soit votre moyen de paiement. Pour utiliser votre cagnotte, réglez simplement votre commande par carte bancaire : en ligne, sur la borne ou au comptoir.', 'loyalty');