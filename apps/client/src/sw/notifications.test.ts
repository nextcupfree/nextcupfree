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

  it.each(["reminder.almostThere", "reminder.rewardWaiting", "reminder.winBack", "reminder.birthday"])("shows a Reminder (%s) with the server text, one per business", (kind) => {
    const data = { kind, title: "Кофейня: награда ждёт", body: "Заберите при следующем визите.", businessId: "bus_1" };
    const { title, options } = notificationFor(data);
    expect(title).toBe("Кофейня: награда ждёт");
    expect(options).toMatchObject({ body: "Заберите при следующем визите.", tag: "reminder-bus_1", data });
    expect(options.requireInteraction).toBeUndefined();
  });

  it("still shows something for a malformed payload", () => {
    expect(notificationFor({ nope: true })).toEqual({ title: "nextcupfree", options: { icon: "/icons/icon-192.png" } });
    expect(notificationFor(null).title).toBe("nextcupfree");
  });
});

describe("clickUrl", () => {
  it("opens the card of the business a Reminder came from", () => {
    expect(clickUrl({ kind: "reminder.winBack", title: "t", body: "b", businessId: "bus_1" }, origin)).toBe("/cards/bus_1");
    expect(clickUrl({ kind: "reminder.almostThere", title: "t", body: "b" }, origin)).toBe("/");
    expect(clickUrl({ kind: "reminder.birthday", title: "t", body: "b", businessId: "bus_2" }, origin)).toBe("/cards/bus_2");
  });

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

describe("survey invitation", () => {
  const invitation = { kind: "broadcast", title: "Кофейня A", body: "Ответьте на 3 вопроса", businessId: "bus_1", surveyId: "srv_1" };

  it("opens the card with the survey, whatever the link", () => {
    expect(clickUrl(invitation, origin)).toBe("/cards/bus_1?survey=srv_1");
    expect(clickUrl({ ...invitation, url: "https://example.com/promo" }, origin)).toBe("/cards/bus_1?survey=srv_1");
    expect(clickUrl({ ...invitation, businessId: "bus 2", surveyId: "srv/2" }, origin)).toBe("/cards/bus%202?survey=srv%2F2");
  });

  it("falls back to the usual routing without a business or with a malformed survey id", () => {
    expect(clickUrl({ ...invitation, businessId: undefined }, origin)).toBe("/");
    expect(clickUrl({ ...invitation, surveyId: 42 }, origin)).toBe("/cards/bus_1");
  });
});

describe("referral and expiring notifications", () => {
  const rewarded = { kind: "referral.rewarded", title: "Кофейня A", body: "Ваш друг пришёл: +2", url: "/", businessId: "bus_1" };

  it("shows the referral bonus and the expiring reminder with the server text", () => {
    expect(notificationFor(rewarded)).toMatchObject({ title: "Кофейня A", options: { body: "Ваш друг пришёл: +2", data: rewarded } });
    const expiring = { kind: "reminder.expiring", title: "Кофейня A", body: "Баллы скоро сгорят", businessId: "bus_1" };
    expect(notificationFor(expiring)).toMatchObject({ title: "Кофейня A", options: { tag: "reminder-bus_1" } });
  });

  it("opens the card of the business on a referral bonus", () => {
    expect(clickUrl(rewarded, origin)).toBe("/cards/bus_1");
  });
});


describe("a write-off of a Prepaid pack", () => {
  const used = { kind: "pack.used", title: "Кофейня A", body: "10 кофе: −1, осталось 7", url: "/cards/bus_1", businessId: "bus_1" };

  it("is shown with the server text, never replaces another one and opens the card", () => {
    const shown = notificationFor(used);
    expect(shown).toMatchObject({ title: "Кофейня A", options: { body: "10 кофе: −1, осталось 7", data: used } });
    expect(shown.options.tag).toBeUndefined();
    expect(clickUrl(used, "https://app.example")).toBe("/cards/bus_1");
  });
});
