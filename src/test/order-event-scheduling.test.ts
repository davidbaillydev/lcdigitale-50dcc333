import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const deadlineRule = readFileSync("drizzle/migrations/0051_delivery_only_accept_deadline.sql", "utf8");
const callback = readFileSync("drizzle/migrations/0059_prepare_individual_order_expiration_callbacks.sql", "utf8");
const expiration = readFileSync("drizzle/migrations/0060_schedule_individual_delivery_expirations.sql", "utf8");
const resume = readFileSync("drizzle/migrations/0061_schedule_individual_order_resumes.sql", "utf8");
const publishedCallback = readFileSync("drizzle/migrations/0062_use_published_order_expiration_callback.sql", "utf8");
const clockTime = readFileSync("drizzle/migrations/0063_use_clock_time_for_delayed_order_events.sql", "utf8");

describe("échéances sans surveillance permanente", () => {
  it("conserve exactement 300 secondes et seulement pour la livraison", () => {
    expect(deadlineRule).toContain("IF NEW.mode <> 'delivery' THEN");
    expect(deadlineRule).toContain("NEW.accept_deadline := now() + interval '300 seconds'");
  });

  it("programme chaque livraison à son échéance avec deux rappels bornés", () => {
    expect(expiration).toContain("FOREACH _offset IN ARRAY ARRAY[0, 5, 15] LOOP");
    expect(expiration).toContain("_run_at := _deadline + make_interval(mins => _offset)");
    expect(expiration).toContain("PERFORM pg_sleep(_delay)");
    expect(expiration).toContain("accept_deadline <= now()");
    expect(expiration).not.toContain("'* * * * *'");
  });

  it("exclut les autres modes et les commandes de test", () => {
    expect(expiration).toContain("AND mode = 'delivery' AND status = 'new' AND missed_at IS NULL");
    expect(expiration).toContain("AND NOT COALESCE(is_test, false)");
  });

  it("ne donne les jetons de rappel à aucun visiteur ni compte restaurant", () => {
    expect(callback).toContain("GRANT ALL ON public.order_expiration_jobs TO service_role");
    expect(callback).not.toMatch(/GRANT\s+[^;]+\s+TO\s+(anon|authenticated)/i);
    expect(callback).toContain("ALTER TABLE public.order_expiration_jobs ENABLE ROW LEVEL SECURITY");
  });

  it("utilise l’adresse publiée stable pour le traitement individuel", () => {
    expect(publishedCallback).toContain("https://project--ef4b1d64-ea31-491e-adcc-0d022b6d298c.lovable.app/api/public/jobs/expire-order");
    expect(publishedCallback).toContain("body := jsonb_build_object('orderId', _order_id, 'token', _token)");
  });

  it("utilise l’heure réelle après pg_sleep, pas l’heure de début de transaction", () => {
    expect(clockTime).toContain("accept_deadline <= clock_timestamp()");
    expect(clockTime).toContain("missed_at = clock_timestamp()");
    expect(clockTime).toContain("ordersResumeAt')::timestamptz <= clock_timestamp()");
  });

  it("programme la reprise au service prévu avec un seul rappel", () => {
    expect(resume).toContain("FOREACH _offset IN ARRAY ARRAY[0, 5] LOOP");
    expect(resume).toContain("deadline := public.next_order_service(NEW.opening,now())");
    expect(resume).toContain("(config->>'ordersResumeAt')::timestamptz <= now()");
    expect(resume).not.toContain("'* * * * *'");
  });
});
