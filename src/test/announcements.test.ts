import { describe, expect, it } from "vitest";
import { announcementRecipients, pendingAnnouncements, unreadRestaurants, type Announcement } from "@/lib/announcements";

const now = Date.parse("2026-12-13T12:00:00Z");
const a = (id: string, status: string, published_at: string | null): Announcement => ({ id, title: id, body: "", action: "", status, published_at });

describe("annonces des nouveautés", () => {
  it("rien ne s'affiche sans publication par l'agence", () => {
    expect(pendingAnnouncements([a("d", "draft", null), a("x", "archived", "2026-12-10T00:00:00Z")], [], ["r1"], now)).toEqual([]);
  });
  it("une annonce publiée s'affiche tant que le restaurant n'a pas cliqué « J'ai compris »", () => {
    const list = [a("p", "published", "2026-12-12T00:00:00Z")];
    expect(pendingAnnouncements(list, [], ["r1"], now).map((x) => x.id)).toEqual(["p"]);
    expect(pendingAnnouncements(list, [{ announcement_id: "p", restaurant_id: "r1" }], ["r1"], now)).toEqual([]);
    expect(pendingAnnouncements(list, [{ announcement_id: "p", restaurant_id: "r2" }], ["r1"], now)).toHaveLength(1);
  });
  it("les anciennes annonces ne sont plus proposées, et l'ordre est chronologique", () => {
    const list = [a("b", "published", "2026-12-12T00:00:00Z"), a("old", "published", "2026-09-01T00:00:00Z"), a("a", "published", "2026-12-01T00:00:00Z")];
    expect(pendingAnnouncements(list, [], ["r1"], now).map((x) => x.id)).toEqual(["a", "b"]);
  });
  it("la lecture ne s'enregistre que pour les restaurants qui ne l'ont pas encore", () => {
    expect(unreadRestaurants("p", [{ announcement_id: "p", restaurant_id: "r1" }], ["r1", "r2"])).toEqual(["r2"]);
  });
  it("un e-mail par gérant, restaurants hors ligne exclus, adresse du restaurant en repli", () => {
    const rs = [{ id: "r1", active: true, email: "resto1@x.fr" }, { id: "r2", active: true, email: "resto2@x.fr" }, { id: "r3", active: false, email: "off@x.fr" }, { id: "r4", active: true, email: null }];
    const m = [{ restaurant_id: "r1", email: "Boss@x.fr" }, { restaurant_id: "r4", email: "boss@x.fr" }, { restaurant_id: "r3", email: "autre@x.fr" }];
    expect(announcementRecipients(rs, m).sort()).toEqual(["boss@x.fr", "resto2@x.fr"]);
  });
});
