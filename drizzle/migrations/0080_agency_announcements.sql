CREATE TABLE public.agency_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL,
  action text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  published_at timestamptz,
  published_by uuid,
  email_started_at timestamptz,
  email_report jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agency_announcements_status_idx ON public.agency_announcements (status, published_at DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.agency_announcements TO authenticated;
GRANT ALL ON public.agency_announcements TO service_role;
ALTER TABLE public.agency_announcements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Published announcements readable by staff, all by agency" ON public.agency_announcements FOR SELECT TO authenticated
  USING (status = 'published' OR (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Agency creates announcements" ON public.agency_announcements FOR INSERT TO authenticated
  WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Agency updates announcements" ON public.agency_announcements FOR UPDATE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Agency deletes announcements" ON public.agency_announcements FOR DELETE TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));

CREATE TABLE public.announcement_reads (
  announcement_id uuid NOT NULL REFERENCES public.agency_announcements(id) ON DELETE CASCADE,
  restaurant_id uuid NOT NULL REFERENCES public.restaurants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (announcement_id, restaurant_id)
);
CREATE INDEX announcement_reads_restaurant_idx ON public.announcement_reads (restaurant_id);
GRANT SELECT, INSERT ON public.announcement_reads TO authenticated;
GRANT ALL ON public.announcement_reads TO service_role;
ALTER TABLE public.announcement_reads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Reads visible to the restaurant team and agency" ON public.announcement_reads FOR SELECT TO authenticated
  USING (restaurant_id IN (SELECT restaurant_id FROM public.restaurant_members WHERE user_id = (select auth.uid()))
    OR (select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Restaurant members acknowledge published announcements" ON public.announcement_reads FOR INSERT TO authenticated
  WITH CHECK (user_id = (select auth.uid())
    AND restaurant_id IN (SELECT restaurant_id FROM public.restaurant_members WHERE user_id = (select auth.uid()))
    AND announcement_id IN (SELECT id FROM public.agency_announcements WHERE status = 'published'));

INSERT INTO public.agency_announcements (title, body, action) VALUES
 ('Des tickets plus lisibles', 'Le texte de vos tickets de cuisine et de caisse est désormais plus gros, sans rien changer à leur présentation. Un nouveau niveau « Très grand » permet de lire un ticket à distance, par exemple depuis le passe.', 'Aucune action obligatoire. Pour changer la taille : Réglages → Impression des tickets → Taille du texte. Les tickets sont un peu plus longs avec les grands niveaux.'),
 ('Cagnotte fidélité : utilisable par carte bancaire', 'Vos clients continuent de gagner des points sur toutes leurs commandes payées. La cagnotte, elle, ne se dépense plus qu''avec un paiement par carte bancaire : en ligne, sur le terminal de la borne ou en caisse avec un règlement 100 % carte.', 'Prévenez votre équipe : en caisse, la cagnotte ne s''applique que si le client règle la totalité par carte.');