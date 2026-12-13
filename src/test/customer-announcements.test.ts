import { describe, expect, it } from "vitest";
import { concernsRestaurant, currentCustomerAnnouncement, parseDismissed, type CustomerAnnouncement } from "@/lib/customer-announcements";
import { selectWave } from "@/lib/campaign-waves";

const now = Date.parse("2026-12-13T12:00:00Z");
const a = (id: string, over: Partial<CustomerAnnouncement> = {}): CustomerAnnouncement => ({ id, title: "t", body: "b", required_feature: null, status: "published", published_at: "2026-12-10T10:00:00Z", ...over });

describe("annonces clients", () => {
  it("n'affiche jamais un brouillon ni une annonce retirée", () => {
    expect(currentCustomerAnnouncement([a("1", { status: "draft", published_at: null }), a("2", { status: "archived" })], [], {}, now)).toBeNull();
  });
  it("affiche la plus récente et respecte la fermeture par le client", () => {
    const list = [a("1"), a("2", { published_at: "2026-12-12T10:00:00Z" })];
    expect(currentCustomerAnnouncement(list, [], {}, now)?.id).toBe("2");
    expect(currentCustomerAnnouncement(list, ["2"], {}, now)?.id).toBe("1");
    expect(currentCustomerAnnouncement(list, ["1", "2"], {}, now)).toBeNull();
  });
  it("cesse d'afficher une annonce après 30 jours", () => {
    expect(currentCustomerAnnouncement([a("1", { published_at: "2026-11-01T10:00:00Z" })], [], {}, now)).toBeNull();
  });
  it("réserve une annonce fidélité aux restaurants qui ont la fidélité", () => {
    expect(concernsRestaurant("loyalty", {})).toBe(false);
    expect(concernsRestaurant("loyalty", { loyalty: true })).toBe(true);
    expect(concernsRestaurant(null, {})).toBe(true);
    expect(concernsRestaurant("inconnu", { inconnu: true })).toBe(false);
    expect(currentCustomerAnnouncement([a("1", { required_feature: "loyalty" })], [], {}, now)).toBeNull();
  });
  it("n'écrit jamais deux fois à une adresse déjà servie, y compris par un autre restaurant", () => {
    const rows = Array.from({ length: 150 }, (_, i) => ({ id: `c${i}`, email: `Client${i}@x.fr`, name: null }));
    const first = selectWave(rows.map((r) => r.id), rows, 100, ["client0@x.fr"]);
    expect(first.recipients).toHaveLength(100);
    expect(first.recipients.some((r) => r.email === "client0@x.fr")).toBe(false);
    const second = selectWave(rows.map((r) => r.id), rows, 100, ["client0@x.fr", ...first.recipients.map((r) => r.email)]);
    expect(second.recipients).toHaveLength(49);
    expect(second.remainingIds).toHaveLength(0);
  });
  it("tolère un stockage local abîmé", () => {
    expect(parseDismissed("{oops")).toEqual([]);
    expect(parseDismissed('["a",3]')).toEqual(["a"]);
  });
});
