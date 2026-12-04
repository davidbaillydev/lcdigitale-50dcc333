import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), update: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({ createServerFn: () => {
  let validate = (d: unknown) => d;
  const b = { middleware: () => b, inputValidator: (fn: typeof validate) => { validate = fn; return b; }, handler: (h: (d: unknown) => unknown) => async (args: { data: unknown; context: unknown }) => h({ ...args, data: validate(args.data) }) };
  return b;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: m.from } }));
import { saveCampaignOffers } from "@/lib/campaign.functions";

const restaurantId = "00000000-0000-4000-8000-000000000001";
const offer = { id: "c-weekend", enabled: true, name: "Week-end en ligne", kind: "percent" as const, value: 10, minOrder: 25, modes: ["pickup" as const], channels: ["web" as const], scope: { categories: ["plats"], items: [] }, days: [5, 6], start: "18:00", end: "22:00", paymentMethod: "card" as const };
const context = { userId: "agency", supabase: { rpc: m.rpc } };
const invoke = saveCampaignOffers as unknown as (args: { data: unknown; context: typeof context }) => Promise<unknown>;

beforeEach(() => {
  vi.clearAllMocks(); m.rpc.mockResolvedValue({ data: true });
  m.from.mockImplementation(() => {
    const q = { select: () => q, eq: () => q, single: async () => ({ data: { config: { marketing: { announcement: { enabled: true, text: "Bienvenue" }, autoDiscounts: [{ id: "r-local", enabled: true, name: "Local", kind: "fixed", value: 2 }] } } }, error: null }),
      update: (value: unknown) => { m.update(value); return { eq: async () => ({ error: null }) }; } };
    return q;
  });
});

describe("offres e-mail par restaurant — agence", () => {
  it("enregistre toutes les conditions et conserve les promotions hors campagne", async () => {
    await invoke({ data: { restaurantId, offers: [offer] }, context });
    const config = m.update.mock.calls[0]?.[0] as { config: { marketing: { announcement: { enabled: boolean; text: string }; autoDiscounts: Record<string, unknown>[] } } };
    expect(config.config.marketing.autoDiscounts).toHaveLength(2);
    expect(config.config.marketing.autoDiscounts[1]).toMatchObject({ ...offer, campaignOnly: true, channels: ["web"] });
    expect(config.config.marketing.announcement).toEqual({ enabled: true, text: "Bienvenue" });
  });
  it("refuse un appel non agence avant toute écriture", async () => {
    m.rpc.mockResolvedValue({ data: false });
    await expect(invoke({ data: { restaurantId, offers: [offer] }, context })).rejects.toThrow("Réservé");
    expect(m.from).not.toHaveBeenCalled(); expect(m.update).not.toHaveBeenCalled();
  });
  it("refuse une remise en pourcentage supérieure à 100", async () => {
    await expect(invoke({ data: { restaurantId, offers: [{ ...offer, value: 101 }] }, context })).rejects.toThrow("100 % maximum");
    expect(m.update).not.toHaveBeenCalled();
  });
});
