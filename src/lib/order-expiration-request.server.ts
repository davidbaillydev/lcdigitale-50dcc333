import { z } from "zod";
import { expireMissedOrders, finalizeExpiredOrder } from "./order-deadline.server";

type Admin = Awaited<typeof import("@/integrations/supabase/client.server")>["supabaseAdmin"];
const inputSchema = z.object({ orderId: z.string().uuid(), token: z.string().uuid() });

type ExpirationJob = {
  token: string;
  accept_deadline: string;
  orders: {
    mode: string;
    status: string;
    missed_at: string | null;
    accept_deadline: string | null;
  } | null;
};

/** Appel horodaté par pg_cron : le jeton est propre à une commande et ne donne aucun autre accès. */
export async function expireOrderRequest(request: Request, db: Admin) {
  let input: z.infer<typeof inputSchema>;
  try {
    input = inputSchema.parse(await request.json());
  } catch {
    return Response.json({ error: "Requête invalide" }, { status: 400 });
  }

  const { data, error } = await db.from("order_expiration_jobs" as never)
    .select("token, accept_deadline, orders(mode, status, missed_at, accept_deadline)")
    .eq("order_id", input.orderId)
    .maybeSingle();
  if (error) return Response.json({ error: "Lecture impossible" }, { status: 500 });
  const job = data as unknown as ExpirationJob | null;
  if (!job || job.token !== input.token) return Response.json({ error: "Non autorisé" }, { status: 401 });

  const order = job.orders;
  const pending = order?.mode === "delivery" && order.status === "new" && !order.missed_at && order.accept_deadline;
  if (pending && Date.parse(order.accept_deadline!) > Date.now()) {
    return Response.json({ expired: 0, reason: "not_due" }, { status: 409 });
  }

  const expired = order?.status === "cancelled" && order.missed_at
    ? await finalizeExpiredOrder(db, input.orderId)
    : await expireMissedOrders(db, input.orderId);
  const { error: cleanupError } = await db.from("order_expiration_jobs" as never).delete().eq("order_id", input.orderId);
  if (cleanupError) return Response.json({ error: "Nettoyage impossible" }, { status: 500 });
  return Response.json({ expired });
}
