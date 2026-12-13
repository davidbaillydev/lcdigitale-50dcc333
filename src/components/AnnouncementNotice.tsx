import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { announcementSince, pendingAnnouncements, unreadRestaurants, type Announcement } from "@/lib/announcements";

/** Annonces publiées par l'agence et pas encore confirmées par ces restaurants (lecture via les règles d'accès du navigateur). */
function useAnnouncements(restaurantIds: string[], enabled: boolean) {
  const qc = useQueryClient();
  const key = ["announcements", restaurantIds.join(",")];
  const { data } = useQuery({
    queryKey: key, enabled: enabled && restaurantIds.length > 0, staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data: list, error } = await supabase.from("agency_announcements").select("id, title, body, action, status, published_at").eq("status", "published").gte("published_at", announcementSince()).order("published_at");
      if (error) throw new Error(error.message);
      if (!list?.length) return { list: [] as Announcement[], reads: [] as { announcement_id: string; restaurant_id: string }[] };
      const { data: reads, error: readError } = await supabase.from("announcement_reads").select("announcement_id, restaurant_id").in("restaurant_id", restaurantIds).in("announcement_id", list.map((a) => a.id));
      if (readError) throw new Error(readError.message);
      return { list, reads: reads ?? [] };
    },
  });
  const pending = data ? pendingAnnouncements(data.list, data.reads, restaurantIds) : [];
  const ack = useMutation({
    mutationFn: async (announcementId: string) => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("Session expirée");
      const rows = unreadRestaurants(announcementId, data?.reads ?? [], restaurantIds).map((restaurant_id) => ({ announcement_id: announcementId, restaurant_id, user_id: auth.user.id }));
      if (!rows.length) return;
      const { error } = await supabase.from("announcement_reads").upsert(rows, { onConflict: "announcement_id,restaurant_id", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["announcements"] }),
    onError: () => toast.error("Lecture non enregistrée, réessayez."),
  });
  return { pending, ack };
}

function AnnouncementDialog({ a, more, open, onOpenChange, onAck, busy }: { a: Announcement; more: number; open: boolean; onOpenChange: (o: boolean) => void; onAck: () => void; busy: boolean }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary"><Megaphone className="h-4 w-4" aria-hidden />Nouveauté{more > 0 ? ` · encore ${more} après celle-ci` : ""}</p>
          <DialogTitle className="text-2xl">{a.title}</DialogTitle>
          <DialogDescription className="whitespace-pre-line text-base text-foreground">{a.body}</DialogDescription>
        </DialogHeader>
        <div className="rounded-lg border border-border bg-muted/50 p-4">
          <p className="text-sm font-semibold">De votre côté</p>
          <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{a.action.trim() || "Aucune action de votre part."}</p>
        </div>
        <DialogFooter><Button className="min-h-12 w-full sm:w-auto" disabled={busy} onClick={onAck}>J'ai compris</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Espace restaurant : fenêtre à l'ouverture, une annonce à la fois, jusqu'au clic sur « J'ai compris ». */
export function AnnouncementModal({ restaurantIds, enabled }: { restaurantIds: string[]; enabled: boolean }) {
  const { pending, ack } = useAnnouncements(restaurantIds, enabled);
  const [later, setLater] = useState(false);
  const a = pending[0];
  if (!a || later) return null;
  return <AnnouncementDialog a={a} more={pending.length - 1} open onOpenChange={(o) => { if (!o) setLater(true); }} onAck={() => ack.mutate(a.id)} busy={ack.isPending} />;
}

/** Écran cuisine : bandeau fin, jamais ouvert de lui-même ; le détail ne s'affiche que si l'équipe le demande. */
export function AnnouncementBanner({ restaurantId, enabled }: { restaurantId: string | undefined; enabled: boolean }) {
  const { pending, ack } = useAnnouncements(restaurantId ? [restaurantId] : [], enabled);
  const [hidden, setHidden] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const a = pending.find((x) => !hidden.includes(x.id));
  if (!a) return null;
  return (
    <>
      <div role="status" className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2 border-b border-border bg-muted px-3 py-1.5 text-sm">
        <p className="flex min-w-0 items-center gap-2"><Megaphone className="h-4 w-4 shrink-0 text-primary" aria-hidden /><span className="truncate"><span className="font-semibold">Nouveauté</span> — {a.title}</span></p>
        <Button size="sm" variant="outline" className="min-h-10" onClick={() => setOpen(true)}>Lire</Button>
        <Button size="icon" variant="ghost" className="h-10 w-10" aria-label="Masquer l'annonce pour l'instant" onClick={() => setHidden((h) => [...h, a.id])}><X /></Button>
      </div>
      <AnnouncementDialog a={a} more={0} open={open} onOpenChange={setOpen} onAck={() => ack.mutate(a.id, { onSuccess: () => setOpen(false) })} busy={ack.isPending} />
    </>
  );
}
