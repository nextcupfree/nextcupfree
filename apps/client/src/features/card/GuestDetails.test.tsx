import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GuestCard } from "../../shared/types.ts";
import { card, cardsState, customer, docsProgram, errorBody, fakeServer, renderApp } from "../../test-utils.tsx";

type Birthday = NonNullable<GuestCard["programs"][number]["birthday"]>;
type Handlers = Parameters<typeof fakeServer>[0];

const attrsPath = "PATCH /guest/customers/cus_1/attrs";
const birthdayPath = "PUT /guest/customers/cus_1/birthday";
const fixed: Birthday = { windowDays: 7, counter: "stamps", amount: 3 };
const stored = { month: 3, day: 16, setAt: "2027-01-10T09:00:00Z", changeableAt: "2028-01-10T09:00:00Z" };
const consented = { name: "Аня", nameConsent: { textVersion: "guest-name-v1", at: "2027-01-01T00:00:00Z" } };
const withBirthday = (birthday: Birthday = fixed, extra: Partial<GuestCard> = {}) => card({ programs: [{ ...docsProgram, birthday }], ...extra });
const named = (client: Record<string, unknown> = consented) => customer({ attrs: { client } });

/** Applies the Merge Patch to `client`, like the server. */
function attrsServer(handlers: Handlers = {}, initial: Record<string, unknown> = {}) {
  let client = { ...initial };
  return fakeServer({
    [attrsPath]: (call) => {
      const { patch } = call.body as { patch: Record<string, unknown> };
      client = Object.fromEntries(Object.entries({ ...client, ...patch }).filter(([, v]) => v !== null));
      return { body: { client } };
    },
    [birthdayPath]: () => ({ body: stored }),
    ...handlers,
  });
}

const show = (c: GuestCard, server = attrsServer()) => renderApp({ route: "/cards/bus_1", cards: cardsState([c]), locale: "ru", server });
const open = async (name = "Указать имя") => {
  const button = await screen.findByRole("button", { name });
  await act(async () => button.click());
  return screen.findByRole("dialog", { name: "Мои данные" });
};
const nameInput = (d: HTMLElement) => within(d).getByLabelText("Имя") as HTMLInputElement;
const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });
const button = (d: HTMLElement, name: string) => within(d).getByRole("button", { name }) as HTMLButtonElement;
const save = (d: HTMLElement) => act(async () => button(d, "Сохранить").click());
const nameConsent = (d: HTMLElement) => within(d).queryByRole("checkbox", { name: /обработку имени/ }) as HTMLInputElement | null;
const birthdayConsent = (d: HTMLElement) => within(d).queryByRole("checkbox", { name: /дня и месяца рождения/ }) as HTMLInputElement | null;
const pickDate = (d: HTMLElement, month: string, day: string) => {
  type(within(d).getByLabelText("Месяц"), month);
  type(within(d).getByLabelText("День"), day);
};
const gone = () => waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-10T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("GuestDetails: the name", () => {
  it("is saved with the consent, closes the window and returns the focus", async () => {
    const server = attrsServer();
    show(card(), server);
    const d = await open();
    expect(within(d).queryByLabelText("Месяц")).toBeNull();
    expect(nameConsent(d)).toBeNull();
    expect(button(d, "Сохранить").disabled).toBe(true);
    type(nameInput(d), "  Анна   Мария ");
    expect(button(d, "Сохранить").disabled).toBe(true);
    fireEvent.click(nameConsent(d)!);
    await save(d);
    expect(server.find(attrsPath).map((c) => c.body)).toEqual([
      { patch: { name: "Анна Мария", nameConsent: { textVersion: "guest-name-v1", at: "2027-01-10T12:00:00.000Z" } } },
    ]);
    await gone();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Мои данные" }));
    expect(nameInput(await open("Мои данные")).value).toBe("Анна Мария");
  });

  it("links the privacy policy next to the consent", async () => {
    show(card());
    const d = await open();
    type(nameInput(d), "Аня");
    expect(within(d).getByRole("link", { name: /политик/i }).getAttribute("href")).toBe("/privacy");
  });

  it("keeps what the guest types, also after clearing the field", async () => {
    show(card({ customer: named() }));
    const d = await open("Мои данные");
    type(nameInput(d), "");
    expect(nameInput(d).value).toBe("");
    type(nameInput(d), "Анна ");
    expect(nameInput(d).value).toBe("Анна ");
  });

  it("changes a stored name without asking for the consent again", async () => {
    const server = attrsServer({}, consented);
    show(card({ customer: named() }), server);
    const d = await open("Мои данные");
    expect(nameInput(d).value).toBe("Аня");
    expect(button(d, "Сохранить").disabled).toBe(true);
    type(nameInput(d), "Анна");
    expect(nameConsent(d)).toBeNull();
    await save(d);
    expect(server.find(attrsPath)[0]?.body).toEqual({ patch: { name: "Анна" } });
  });

  it("asks for the consent when the stored one is of another version", async () => {
    show(card({ customer: named({ name: "Аня", nameConsent: { textVersion: "guest-name-v0" } }) }));
    const d = await open("Мои данные");
    type(nameInput(d), "Анна");
    expect(nameConsent(d)).not.toBeNull();
    expect(button(d, "Сохранить").disabled).toBe(true);
  });

  it("refuses spaces only and more than 40 characters", async () => {
    show(card());
    const d = await open();
    type(nameInput(d), "   ");
    expect(nameConsent(d)).toBeNull();
    expect(button(d, "Сохранить").disabled).toBe(true);
    type(nameInput(d), "я".repeat(41));
    expect(within(d).getByText("Не больше 40 символов")).toBeTruthy();
    fireEvent.click(nameConsent(d)!);
    expect(button(d, "Сохранить").disabled).toBe(true);
    type(nameInput(d), "я".repeat(40));
    expect(within(d).queryByText("Не больше 40 символов")).toBeNull();
    expect(button(d, "Сохранить").disabled).toBe(false);
  });

  it("is deleted with its consent by the button or by saving an empty field", async () => {
    const server = attrsServer({}, consented);
    const { unmount } = show(card({ customer: named() }), server);
    const d = await open("Мои данные");
    await act(async () => button(d, "Удалить имя").click());
    expect(server.find(attrsPath)[0]?.body).toEqual({ patch: { name: null, nameConsent: null } });
    expect(nameInput(d).value).toBe("");
    expect(within(d).queryByRole("button", { name: "Удалить имя" })).toBeNull();
    unmount();

    const second = attrsServer({}, consented);
    show(card({ customer: named() }), second);
    const again = await open("Мои данные");
    type(nameInput(again), "");
    await save(again);
    expect(second.find(attrsPath)[0]?.body).toEqual({ patch: { name: null, nameConsent: null } });
    await gone();
    expect(screen.getByRole("button", { name: "Указать имя" })).toBeTruthy();
  });

  it("shows markup in a name as text and ignores a name that is not a string", async () => {
    const { unmount } = show(card({ customer: named({ name: "<b>Аня</b>" }) }));
    expect(nameInput(await open("Мои данные")).value).toBe("<b>Аня</b>");
    unmount();
    show(card({ customer: named({ name: { evil: true } }) }));
    expect(nameInput(await open()).value).toBe("");
  });

  it("keeps the window open with the typed name when saving fails", async () => {
    const server = attrsServer({ [attrsPath]: () => ({ status: 500, body: errorBody("INTERNAL") }) });
    show(card(), server);
    const d = await open();
    type(nameInput(d), "Аня");
    fireEvent.click(nameConsent(d)!);
    await save(d);
    expect(within(d).getByText("Имя не сохранено.")).toBeTruthy();
    expect(nameInput(d).value).toBe("Аня");
    expect(button(d, "Сохранить").disabled).toBe(false);
  });

  it("closes with × and Esc without saving", async () => {
    const server = attrsServer();
    show(card(), server);
    let d = await open();
    type(nameInput(d), "Аня");
    await act(async () => button(d, "Закрыть").click());
    await gone();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Указать имя" }));
    d = await open();
    expect(nameInput(d).value).toBe("");
    fireEvent(d, new Event("cancel", { cancelable: true }));
    await gone();
    expect(server.find(attrsPath)).toEqual([]);
  });
});

describe("GuestDetails: the birthday", () => {
  it.each([
    ["a fixed accrual", fixed, "Укажите день рождения — подарок +3 отметки"],
    ["a percent", { windowDays: 7, percent: 50 }, "Укажите день рождения — подарок +50 % к покупке"],
    ["a discount", { windowDays: 7, discountPercent: 10 }, "Укажите день рождения — скидка 10 % на покупку"],
    ["a text only", { windowDays: 7, text: "Десерт" }, "Укажите день рождения — вас ждёт подарок"],
  ] as const)("invites with %s", async (_name, birthday, text) => {
    show(withBirthday(birthday));
    expect(within(await open()).getByText(text)).toBeTruthy();
  });

  it("shows the Owner's text as plain text with any gift", async () => {
    show(withBirthday({ windowDays: 7, discountPercent: 10, text: "На всё <b>меню</b>" }));
    expect(within(await open()).getByText("На всё <b>меню</b>")).toBeTruthy();
  });

  it("is saved alone with its own consent", async () => {
    const server = attrsServer();
    show(withBirthday(), server);
    const d = await open();
    expect(birthdayConsent(d)).toBeNull();
    type(within(d).getByLabelText("Месяц"), "3");
    expect(button(d, "Сохранить").disabled).toBe(true);
    pickDate(d, "3", "16");
    expect(nameConsent(d)).toBeNull();
    expect(button(d, "Сохранить").disabled).toBe(true);
    fireEvent.click(birthdayConsent(d)!);
    await save(d);
    expect(server.find(birthdayPath)[0]?.body).toEqual({ month: 3, day: 16, consent: { textVersion: "birthday-v1" } });
    expect(server.find(attrsPath)).toEqual([]);
    await gone();
    const again = await open("Мои данные");
    expect(within(again).getByText("Ваш день рождения: 16 марта")).toBeTruthy();
    expect(within(again).getByText("Подарок при покупке в дни 9–23 марта")).toBeTruthy();
  });

  it("names one day when the gift is for the birthday only", async () => {
    show(withBirthday({ windowDays: 0, discountPercent: 10 }, { birthday: stored }));
    expect(within(await open("Мои данные")).getByText("Подарок при покупке 16 марта")).toBeTruthy();
  });

  it("a picked date can be taken back, and the days follow the month", async () => {
    show(withBirthday());
    const d = await open();
    pickDate(d, "1", "31");
    type(within(d).getByLabelText("Месяц"), "2");
    const day = within(d).getByLabelText("День") as HTMLSelectElement;
    expect([...day.options].map((o) => o.value).at(-1)).toBe("29");
    expect(day.value).toBe("0");
    type(within(d).getByLabelText("Месяц"), "0");
    type(nameInput(d), "Аня");
    fireEvent.click(nameConsent(d)!);
    expect(button(d, "Сохранить").disabled).toBe(false);
  });

  it("saves both parts at once; a failed part stays and only it is sent again", async () => {
    let fail = true;
    const server = attrsServer({ [birthdayPath]: () => (fail ? { status: 500, body: errorBody("INTERNAL") } : { body: stored }) });
    show(withBirthday(), server);
    const d = await open();
    type(nameInput(d), "Аня");
    fireEvent.click(nameConsent(d)!);
    pickDate(d, "3", "16");
    fireEvent.click(birthdayConsent(d)!);
    await save(d);
    expect(within(d).getByText("День рождения не сохранён.")).toBeTruthy();
    expect(within(d).queryByText("Имя не сохранено.")).toBeNull();
    expect((within(d).getByLabelText("День") as HTMLSelectElement).value).toBe("16");
    fail = false;
    await save(d);
    expect(server.find(attrsPath)).toHaveLength(1);
    expect(server.find(birthdayPath)).toHaveLength(2);
    await gone();
  });

  it("keeps the saved date when the name fails", async () => {
    const server = attrsServer({ [attrsPath]: () => ({ status: 500, body: errorBody("INTERNAL") }) });
    show(withBirthday(), server);
    const d = await open();
    type(nameInput(d), "Аня");
    fireEvent.click(nameConsent(d)!);
    pickDate(d, "3", "16");
    fireEvent.click(birthdayConsent(d)!);
    await save(d);
    expect(within(d).getByText("Имя не сохранено.")).toBeTruthy();
    expect(within(d).getByText("Ваш день рождения: 16 марта")).toBeTruthy();
    await save(d);
    expect(server.find(birthdayPath)).toHaveLength(1);
    expect(server.find(attrsPath)).toHaveLength(2);
  });

  it("explains the yearly limit", async () => {
    const limit = { error: { code: "LIMIT_EXCEEDED", message: "no", details: { limit: "birthday", retryAfterSeconds: 100 } } };
    show(withBirthday(), attrsServer({ [birthdayPath]: () => ({ status: 422, body: limit }) }));
    const d = await open();
    pickDate(d, "5", "1");
    fireEvent.click(birthdayConsent(d)!);
    await save(d);
    expect(within(d).getByText("Дату можно менять раз в год.")).toBeTruthy();
  });

  it("can be changed only after a year", async () => {
    const { unmount } = show(withBirthday(fixed, { birthday: stored }));
    let d = await open("Мои данные");
    expect(button(d, "Изменить").disabled).toBe(true);
    expect(within(d).getByText("Изменить дату можно с 10 января 2028 г.")).toBeTruthy();
    unmount();
    show(withBirthday(fixed, { birthday: { ...stored, setAt: "2025-12-01T09:00:00Z", changeableAt: "2026-12-01T09:00:00Z" } }));
    d = await open("Мои данные");
    fireEvent.click(button(d, "Изменить"));
    expect((within(d).getByLabelText("Месяц") as HTMLSelectElement).value).toBe("3");
    expect(button(d, "Сохранить").disabled).toBe(true);
    type(within(d).getByLabelText("День"), "17");
    expect(birthdayConsent(d)).not.toBeNull();
  });

  it("is deleted after a confirmation, also when the gift is off", async () => {
    const deletePath = "DELETE /guest/customers/cus_1/birthday";
    for (const c of [withBirthday(fixed, { birthday: stored }), card({ birthday: stored })]) {
      const server = attrsServer({ [deletePath]: () => ({ status: 204 }) });
      const { unmount } = show(c, server);
      const d = await open("Мои данные");
      fireEvent.click(button(d, "Удалить дату"));
      expect(server.find(deletePath)).toHaveLength(0);
      await act(async () => button(d, "Да, удалить").click());
      expect(server.find(deletePath)).toHaveLength(1);
      expect(within(d).queryByText(/Ваш день рождения/)).toBeNull();
      unmount();
    }
  });

  it("English strings", async () => {
    renderApp({ route: "/cards/bus_1", cards: cardsState([withBirthday({ windowDays: 7, percent: 50 }, { birthday: stored })]) });
    await act(async () => (await screen.findByRole("button", { name: "My details" })).click());
    const d = await screen.findByRole("dialog", { name: "My details" });
    expect(within(d).getByText("Your birthday: March 16")).toBeTruthy();
    expect(within(d).getByText("Gift from March 9 – 23 with a purchase")).toBeTruthy();
  });
});
