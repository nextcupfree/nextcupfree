import { describe, expect, it } from "vitest";
import { clickUrl, notificationFor } from "./notifications.ts";

const origin = "https://nextcupfree.com";
const confirm = { kind: "redemption.confirm", title: "Подтвердите списание", body: "6 отметок → Бесплатный кофе", redemptionId: "rdm_1", confirmToken: "t0k/+", url: "/redemptions/rdm_1" };

describe("notificationFor", () => {
  it("keeps a Redemption confirmation on screen and tags it", () => {
    const { title, options } = notificationFor(confirm);
    expect(title).toBe("Подтвердите списание");
    expect(options).toMatchObject({ body: "6 отметок → Бесплатный кофе", requireInteraction: true, tag: "redemption-rdm_1", data: confirm });
  });

  it("shows a Broadcast with its image", () => {
    const { options } = notificationFor({ kind: "broadcast", title: "Акция", body: "Скидка", imageUrl: "/img.png" });
    expect(options).toMatchObject({ body: "Скидка", image: "/img.png" });
    expect(options.requireInteraction).toBeUndefined();
  });

  it("still shows something for a malformed payload", () => {
    expect(notificationFor({ nope: true })).toEqual({ title: "nextcupfree", options: { icon: "/icons/icon-192.png" } });
    expect(notificationFor(null).title).toBe("nextcupfree");
  });
});

describe("clickUrl", () => {
  it("opens the confirmation page with the token", () => {
    expect(clickUrl(confirm, origin)).toBe("/redemptions/rdm_1?confirmToken=t0k%2F%2B");
  });

  it("opens the redemption page without a token when it is missing", () => {
    expect(clickUrl({ ...confirm, confirmToken: undefined }, origin)).toBe("/redemptions/rdm_1");
  });

  it.each([
    ["/cards/bus_1?x=1", "/cards/bus_1?x=1"],
    ["https://nextcupfree.com/privacy", "/privacy"],
    ["https://example.com/promo", "https://example.com/promo"],
    ["http://example.com/promo", "/"],
    ["javascript:alert(1)", "/"],
  ])("routes a Broadcast link %s → %s", (url, expected) => {
    expect(clickUrl({ kind: "broadcast", title: "t", body: "b", url }, origin)).toBe(expected);
  });

  it.each([
    [undefined, "/cards/biz_1"],
    ["javascript:alert(1)", "/cards/biz_1"],
    ["http://example.com/promo", "/cards/biz_1"],
  ])("opens the card of the business for a Broadcast with link %s", (url, expected) => {
    expect(clickUrl({ kind: "broadcast", title: "t", body: "b", businessId: "biz_1", ...(url ? { url } : {}) }, origin)).toBe(expected);
  });

  it("opens the app for a Broadcast without a link and a business", () => {
    expect(clickUrl({ kind: "broadcast", title: "t", body: "b" }, origin)).toBe("/");
  });

  it("opens the app for unknown data", () => {
    expect(clickUrl(undefined, origin)).toBe("/");
  });
});
