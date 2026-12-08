import { describe, expect, it } from "vitest";
import { business } from "../../test-utils.tsx";
import { localDate, promoOf, reviewKey, reviewLinkOf, reviewPlace, reviewSnoozed, snoozeReview } from "./promo.ts";

const withPublic = (pub: Record<string, unknown>) => ({ ...business, attrs: { public: pub } });

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, v),
  };
}

describe("promoOf", () => {
  const today = "2026-12-09";

  it("reads the text and an https link", () => {
    expect(promoOf(withPublic({ promoText: " Какао за полцены ", promoUrl: "https://example.com/menu" }), today)).toEqual({
      text: "Какао за полцены",
      url: "https://example.com/menu",
    });
  });

  it("drops links that are not https", () => {
    for (const promoUrl of ["http://example.com", "javascript:alert(1)", "/menu", 42]) {
      expect(promoOf(withPublic({ promoText: "Акция", promoUrl }), today)).toEqual({ text: "Акция" });
    }
  });

  it("has no banner without a valid text", () => {
    expect(promoOf(business, today)).toBeUndefined();
    expect(promoOf(withPublic({ promoText: "  " }), today)).toBeUndefined();
    expect(promoOf(withPublic({ promoText: 5 }), today)).toBeUndefined();
    expect(promoOf(withPublic({ promoText: "x".repeat(141) }), today)).toBeUndefined();
  });

  it("shows the banner through promoUntil inclusive, by the local date", () => {
    expect(promoOf(withPublic({ promoText: "Акция", promoUntil: "2026-12-09" }), today)).toBeDefined();
    expect(promoOf(withPublic({ promoText: "Акция", promoUntil: "2026-12-08" }), today)).toBeUndefined();
    expect(promoOf(withPublic({ promoText: "Акция", promoUntil: "9 декабря" }), today)).toBeDefined();
  });

  it("takes the local date", () => {
    expect(localDate(new Date(2026, 11, 9, 23, 59))).toBe("2026-12-09");
    expect(localDate(new Date(2026, 0, 1, 0, 0))).toBe("2026-01-01");
  });
});

describe("review link", () => {
  it("names the place by the host", () => {
    expect(reviewPlace("https://yandex.ru/maps/org/kofeynya/123/reviews/")).toBe("yandex");
    expect(reviewPlace("https://yandex.com.tr/maps/org/1")).toBe("yandex");
    expect(reviewPlace("https://www.google.com/maps/place/x")).toBe("google");
    expect(reviewPlace("https://g.page/r/abc/review")).toBe("google");
    expect(reviewPlace("https://goo.gl/maps/abc")).toBe("google");
    expect(reviewPlace("https://2gis.ru/moscow/firm/1")).toBe("2gis");
    expect(reviewPlace("https://example.com/review")).toBe("other");
    expect(reviewPlace("https://notyandex.ru/x")).toBe("other");
  });

  it("reads an https review link only", () => {
    expect(reviewLinkOf(withPublic({ reviewUrl: "https://2gis.ru/firm/1" }))).toEqual({ url: "https://2gis.ru/firm/1", place: "2gis" });
    expect(reviewLinkOf(withPublic({ reviewUrl: "http://2gis.ru/firm/1" }))).toBeUndefined();
    expect(reviewLinkOf(business)).toBeUndefined();
  });

  it("stays away for 30 days after it was closed or used", () => {
    const storage = memoryStorage();
    const now = Date.parse("2026-12-09T10:00:00Z");
    expect(reviewSnoozed(storage, "bus_1", now)).toBe(false);
    snoozeReview(storage, "bus_1", now);
    expect(storage.getItem(reviewKey("bus_1"))).toBe(String(now));
    expect(reviewSnoozed(storage, "bus_1", now + 29 * 86_400_000)).toBe(true);
    expect(reviewSnoozed(storage, "bus_1", now + 30 * 86_400_000)).toBe(false);
    expect(reviewSnoozed(storage, "bus_2", now)).toBe(false);
  });

  it("survives a storage that throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("private mode");
      },
      setItem: () => {
        throw new Error("private mode");
      },
    } as unknown as Storage;
    expect(reviewSnoozed(broken, "bus_1", 0)).toBe(false);
    expect(() => snoozeReview(broken, "bus_1", 0)).not.toThrow();
  });
});
