import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { card, cardsState, customer, docsProgram, renderApp } from "../../test-utils.tsx";
import type { GuestCard } from "../../shared/types.ts";
import { birthdayConsentVersion, daysInMonth, giftWindow } from "./birthday.ts";

type Birthday = NonNullable<GuestCard["programs"][number]["birthday"]>;
const fixed: Birthday = { windowDays: 7, counter: "stamps", amount: 3 };
const stored = { month: 3, day: 16, setAt: "2027-01-10T09:00:00Z", changeableAt: "2028-01-10T09:00:00Z" };
/** A card with a stored date and the status of the gift. */
const withStatus = (birthday: Birthday, status?: "available" | "given" | "early") =>
  card({ programs: [{ ...docsProgram, birthday }], birthday: stored, customer: customer(status ? { birthdayBonus: { prg_1: status } } : {}) });
const show = (c: GuestCard) => renderApp({ route: "/cards/bus_1", cards: cardsState([c]), locale: "ru" });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("birthday helpers", () => {
  it("days of a month allow 29 February", () => {
    expect(daysInMonth(2)).toBe(29);
    expect(daysInMonth(4)).toBe(30);
    expect(daysInMonth(12)).toBe(31);
  });

  it("the gift window of the coming birthday", () => {
    const at = (iso: string) => new Date(iso);
    expect(giftWindow({ month: 3, day: 16 }, 7, at("2027-01-10T12:00:00"))).toEqual({ start: { month: 3, day: 9 }, end: { month: 3, day: 23 } });
    // The window of this year is still open.
    expect(giftWindow({ month: 1, day: 12 }, 3, at("2027-01-10T12:00:00"))).toEqual({ start: { month: 1, day: 9 }, end: { month: 1, day: 15 } });
    expect(giftWindow({ month: 1, day: 2 }, 3, at("2027-01-10T12:00:00"))).toEqual({ start: { month: 12, day: 30 }, end: { month: 1, day: 5 } });
  });

  it("the consent text version is stable", () => {
    expect(birthdayConsentVersion).toBe("birthday-v1");
  });
});

describe("BirthdayBlock", () => {
  it("shows nothing on the card without a gift program or outside the gift days", async () => {
    for (const c of [card(), withStatus(fixed)]) {
      const { unmount } = show(c);
      await screen.findByRole("heading", { name: "Кофейня A" });
      expect(screen.queryByRole("region", { name: "День рождения" })).toBeNull();
      expect(screen.queryByText(/16 марта/)).toBeNull();
      unmount();
    }
  });

  it.each([
    ["available", fixed, "С днём рождения! Подарок при следующей покупке"],
    ["available", { windowDays: 7, percent: 50 }, "С днём рождения! Подарок при следующей покупке"],
    ["available", { windowDays: 0, discountPercent: 10 }, "С днём рождения! Ваша скидка — 10 %, её сделает кассир"],
    ["available", { windowDays: 7, text: "Десерт" }, "С днём рождения! Вас ждёт подарок"],
    ["given", fixed, "Подарок получен"],
    ["early", fixed, "Дата указана меньше чем за 30 дней до дня рождения — подарок в следующем году"],
    ["early", { windowDays: 7, discountPercent: 10 }, "Дата указана меньше чем за 30 дней до дня рождения — подарок в следующем году"],
  ] as const)("shows %s of %j", async (status, birthday, text) => {
    show(withStatus(birthday, status));
    const region = await screen.findByRole("region", { name: "День рождения" });
    expect(within(region).getByText(text)).toBeTruthy();
  });

  it("adds the Owner's text only while the gift waits", async () => {
    const gift = { ...fixed, text: "И <b>десерт</b>" };
    const { unmount } = show(withStatus(gift, "available"));
    expect(await screen.findByText("И <b>десерт</b>")).toBeTruthy();
    unmount();
    show(withStatus(gift, "given"));
    await screen.findByText("Подарок получен");
    expect(screen.queryByText("И <b>десерт</b>")).toBeNull();
  });
});
