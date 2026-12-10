import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { card, cardsState, customer, docsProgram, fakeServer, renderApp } from "../../test-utils.tsx";
import type { GuestCard } from "../../shared/types.ts";
import { birthdayConsentVersion, daysInMonth, giftWindow } from "./birthday.ts";

const fixed = { windowDays: 7, counter: "stamps", amount: 3 };
const percent = { windowDays: 7, percent: 50 };
const withBirthday = (birthday: { windowDays: number; counter?: string; amount?: number; percent?: number } = fixed, extra: Partial<GuestCard> = {}) => card({ programs: [{ ...docsProgram, birthday }], ...extra });
const stored = { month: 3, day: 16, setAt: "2027-01-10T09:00:00Z", changeableAt: "2028-01-10T09:00:00Z" };
const block = () => screen.getByRole("region", { name: /рождени|birthday/i });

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
  it("is not shown when no program has the birthday bonus", async () => {
    renderApp({ route: "/cards/bus_1", cards: cardsState([card()]), locale: "ru" });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect(screen.queryByRole("region", { name: /рождени/i })).toBeNull();
  });

  it("invites to set the date with the gift of the program", async () => {
    const { unmount } = renderApp({ route: "/cards/bus_1", cards: cardsState([withBirthday()]), locale: "ru" });
    expect(await screen.findByText("Укажите день рождения — подарок +3 отметки")).toBeTruthy();
    unmount();
    renderApp({ route: "/cards/bus_1", cards: cardsState([withBirthday(percent)]), locale: "ru" });
    expect(await screen.findByText("Укажите день рождения — подарок +50 % к покупке")).toBeTruthy();
  });

  it("saves day and month only with the consent, then shows the date and the gift days", async () => {
    const server = fakeServer({ "PUT /guest/customers/cus_1/birthday": () => ({ body: stored }) });
    renderApp({ route: "/cards/bus_1", cards: cardsState([withBirthday()]), locale: "ru", server });
    await screen.findByText("Укажите день рождения — подарок +3 отметки");
    const region = block();
    fireEvent.change(within(region).getByLabelText("Месяц"), { target: { value: "3" } });
    fireEvent.change(within(region).getByLabelText("День"), { target: { value: "16" } });
    const save = within(region).getByRole("button", { name: "Сохранить" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    const consent = within(region).getByRole("checkbox");
    expect(within(region).getByRole("link", { name: /политик/i }).getAttribute("href")).toBe("/privacy");
    fireEvent.click(consent);
    expect(save.disabled).toBe(false);
    await act(async () => save.click());
    const [call] = server.find("PUT /guest/customers/cus_1/birthday");
    expect(call?.body).toEqual({ month: 3, day: 16, consent: { textVersion: "birthday-v1" } });
    expect(call?.headers.get("idempotency-key")).toBeTruthy();
    expect(await screen.findByText("Ваш день рождения: 16 марта")).toBeTruthy();
    expect(screen.getByText("Подарок в дни с 9 по 23 марта при покупке")).toBeTruthy();
  });

  it("the days follow the month", async () => {
    renderApp({ route: "/cards/bus_1", cards: cardsState([withBirthday()]), locale: "ru" });
    await screen.findByText("Укажите день рождения — подарок +3 отметки");
    fireEvent.change(within(block()).getByLabelText("Месяц"), { target: { value: "2" } });
    const day = within(block()).getByLabelText("День") as HTMLSelectElement;
    expect([...day.options].map((o) => o.value).at(-1)).toBe("29");
  });

  it.each([
    ["available", "С днём рождения! Подарок при следующей покупке"],
    ["given", "Подарок получен"],
    ["early", "Дата указана меньше чем за 30 дней до дня рождения — подарок в следующем году"],
  ] as const)("shows the bonus status %s", async (status, text) => {
    const c = withBirthday(fixed, { birthday: stored, customer: customer({ birthdayBonus: { prg_1: status } }) });
    renderApp({ route: "/cards/bus_1", cards: cardsState([c]), locale: "ru" });
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it("the date can be changed only after a year", async () => {
    const { unmount } = renderApp({ route: "/cards/bus_1", cards: cardsState([withBirthday(fixed, { birthday: stored })]), locale: "ru" });
    expect(((await screen.findByRole("button", { name: "Изменить" })) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Изменить дату можно с 10 января 2028 г.")).toBeTruthy();
    unmount();
    const old = { ...stored, setAt: "2025-12-01T09:00:00Z", changeableAt: "2026-12-01T09:00:00Z" };
    renderApp({ route: "/cards/bus_1", cards: cardsState([withBirthday(fixed, { birthday: old })]), locale: "ru" });
    const change = (await screen.findByRole("button", { name: "Изменить" })) as HTMLButtonElement;
    expect(change.disabled).toBe(false);
    fireEvent.click(change);
    expect((within(block()).getByLabelText("Месяц") as HTMLSelectElement).value).toBe("3");
  });

  it("explains the yearly limit", async () => {
    const server = fakeServer({
      "PUT /guest/customers/cus_1/birthday": () => ({ status: 422, body: { error: { code: "LIMIT_EXCEEDED", message: "no", details: { limit: "birthday", retryAfterSeconds: 100 } } } }),
    });
    renderApp({ route: "/cards/bus_1", cards: cardsState([withBirthday()]), locale: "ru", server });
    await screen.findByText("Укажите день рождения — подарок +3 отметки");
    const region = block();
    fireEvent.change(within(region).getByLabelText("Месяц"), { target: { value: "5" } });
    fireEvent.change(within(region).getByLabelText("День"), { target: { value: "1" } });
    fireEvent.click(within(region).getByRole("checkbox"));
    await act(async () => within(region).getByRole("button", { name: "Сохранить" }).click());
    expect(await screen.findByText("Дату можно менять раз в год.")).toBeTruthy();
  });

  it("deletes the date after a confirmation", async () => {
    const server = fakeServer({ "DELETE /guest/customers/cus_1/birthday": () => ({ status: 204 }) });
    renderApp({ route: "/cards/bus_1", cards: cardsState([withBirthday(fixed, { birthday: stored })]), locale: "ru", server });
    fireEvent.click(await screen.findByRole("button", { name: "Удалить дату" }));
    expect(server.find("DELETE /guest/customers/cus_1/birthday")).toHaveLength(0);
    await act(async () => screen.getByRole("button", { name: "Да, удалить" }).click());
    expect(server.find("DELETE /guest/customers/cus_1/birthday")).toHaveLength(1);
    expect(await screen.findByText("Укажите день рождения — подарок +3 отметки")).toBeTruthy();
  });

  it("English strings", async () => {
    renderApp({ route: "/cards/bus_1", cards: cardsState([withBirthday(percent, { birthday: stored })]) });
    expect(await screen.findByText("Your birthday: March 16")).toBeTruthy();
    expect(screen.getByText("Gift from March 9 to March 23 with a purchase")).toBeTruthy();
  });
});
