import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { GuestCard } from "../../shared/types.ts";
import { card, cardsState, customer, errorBody, fakeServer, renderApp, sseResponse } from "../../test-utils.tsx";

type Handlers = Parameters<typeof fakeServer>[0];
type GuestSurvey = NonNullable<GuestCard["survey"]>;

const reward = { programId: "prg_1", counter: "stamps", amount: 2 };
const survey = (overrides: Partial<GuestSurvey> = {}): GuestSurvey => ({
  id: "srv_1",
  title: "Как вам у нас?",
  showAfterAccrual: true,
  reward,
  questions: [
    { id: "taste", kind: "rating", text: "Оцените вкус кофе", required: true },
    { id: "drink", kind: "single", text: "Что берёте чаще?", options: ["Капучино", "Латте", "Американо"], required: true },
    { id: "extras", kind: "multi", text: "Что добавить?", options: ["Сиропы", "Выпечку", "Чай"], required: false },
    { id: "more", kind: "text", text: "Что улучшить?", required: false },
  ],
  ...overrides,
});
const surveyed = (overrides: Partial<GuestSurvey> = {}) => card({ survey: survey(overrides) });
const answered = card({ surveyReward: reward });

const accrualEvent = (kind: string) =>
  sseResponse([{ id: "1", type: "accrual.created", data: { operation: { kind }, balance: 4, customer: customer({ balances: { prg_1: { stamps: 4 } } }) } }]);
const created = { status: 201, body: { id: "srs_1", reward, createdAt: "2026-12-10T10:00:00Z" } };
const server = (handlers: Handlers = {}) =>
  fakeServer({
    "POST /guest/customers/cus_1/survey-responses": () => created,
    "GET /guest/cards": () => ({ body: { cards: [answered] } }),
    ...handlers,
  });
const afterAccrual = (kind: string, handlers: Handlers = {}) => server({ "GET /guest/events": () => accrualEvent(kind), ...handlers });

const dialog = (name = "Как вам у нас?") => screen.findByRole("dialog", { name });
const click = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};
const next = (d: HTMLElement) => click(within(d).getByRole("button", { name: "Next" }));
const openByButton = async () => click(await screen.findByRole("button", { name: "Take the survey" }));

describe("SurveyPrompt", () => {
  it("opens after a staff accrual with the reward line", async () => {
    renderApp({ route: "/cards/bus_1", server: afterAccrual("accrual"), cards: cardsState([surveyed()]) });
    const d = await dialog();
    expect(within(d).getByText("For your answers: +2 stamps with your next purchase")).toBeTruthy();
    expect(within(d).getByText("Question 1 of 4")).toBeTruthy();
    expect(within(d).getByText("Оцените вкус кофе")).toBeTruthy();
  });

  it("shows the reward line in Russian", async () => {
    renderApp({ route: "/cards/bus_1", server: afterAccrual("accrual"), cards: cardsState([surveyed()]), locale: "ru" });
    const d = await dialog();
    expect(within(d).getByText("За ответы: +2 отметки при следующей покупке")).toBeTruthy();
    expect(within(d).getByRole("button", { name: "Далее" })).toBeTruthy();
  });

  it("does not open after welcome-only scans, but «Take the survey» opens it", async () => {
    renderApp({ route: "/cards/bus_1", server: afterAccrual("welcome"), cards: cardsState([surveyed()]) });
    await screen.findByRole("img", { name: /4.*6/ });
    expect(screen.queryByRole("dialog")).toBeNull();
    await openByButton();
    expect(await dialog()).toBeTruthy();
  });

  it("does not open after an accrual when the owner turned it off", async () => {
    renderApp({ route: "/cards/bus_1", server: afterAccrual("accrual"), cards: cardsState([surveyed({ showAfterAccrual: false })]) });
    await screen.findByRole("img", { name: /4.*6/ });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Take the survey" })).toBeTruthy();
  });

  it("goes one question per step, keeps answers on «Back» and sends them with an idempotency key", async () => {
    const s = server();
    renderApp({ route: "/cards/bus_1", server: s, cards: cardsState([surveyed()]) });
    await openByButton();
    const d = await dialog();

    // rating: five buttons, required
    const four = within(d).getByRole("button", { name: "4 of 5" });
    expect(within(d).getAllByRole("button", { name: /of 5$/ })).toHaveLength(5);
    expect(four.getAttribute("aria-pressed")).toBe("false");
    await next(d);
    expect(within(d).getByText("Answer this question to continue.")).toBeTruthy();
    expect(within(d).getByText("Question 1 of 4")).toBeTruthy();
    await click(four);
    expect(four.getAttribute("aria-pressed")).toBe("true");
    expect(within(d).queryByText("Answer this question to continue.")).toBeNull();
    await next(d);

    // single choice: radios of one group
    expect(within(d).getByText("Question 2 of 4")).toBeTruthy();
    const radios = within(d).getAllByRole("radio") as HTMLInputElement[];
    expect(radios).toHaveLength(3);
    expect(new Set(radios.map((r) => r.name)).size).toBe(1);
    expect(radios[0]?.name).not.toBe("");
    await click(within(d).getByRole("radio", { name: "Латте" }));
    await click(within(d).getByRole("button", { name: "Back" }));
    expect(within(d).getByRole("button", { name: "4 of 5" }).getAttribute("aria-pressed")).toBe("true");
    await next(d);
    expect((within(d).getByRole("radio", { name: "Латте" }) as HTMLInputElement).checked).toBe(true);
    await next(d);

    // multiple choice: checkboxes, optional
    expect(within(d).getByText("Question 3 of 4")).toBeTruthy();
    expect(within(d).getByText("(optional)")).toBeTruthy();
    expect(within(d).getAllByRole("checkbox")).toHaveLength(3);
    await click(within(d).getByRole("checkbox", { name: "Сиропы" }));
    await click(within(d).getByRole("checkbox", { name: "Чай" }));
    await next(d);

    // free text with a counter; the last step sends
    expect(within(d).getByText("Question 4 of 4")).toBeTruthy();
    const text = within(d).getByRole("textbox", { name: /Что улучшить\?/ }) as HTMLTextAreaElement;
    expect(text.maxLength).toBe(1000);
    expect(within(d).getByText("0 / 1000")).toBeTruthy();
    fireEvent.change(text, { target: { value: "  Больше десертов  " } });
    expect(within(d).getByText("19 / 1000")).toBeTruthy();
    expect(within(d).queryByRole("button", { name: "Next" })).toBeNull();
    await click(within(d).getByRole("button", { name: "Send" }));

    const [call] = s.find("POST /guest/customers/cus_1/survey-responses");
    expect(call?.body).toEqual({
      surveyId: "srv_1",
      answers: [
        { questionId: "taste", rating: 4 },
        { questionId: "drink", choice: 1 },
        { questionId: "extras", choices: [0, 2] },
        { questionId: "more", text: "Больше десертов" },
      ],
    });
    expect(call?.headers.get("Idempotency-Key")).toBeTruthy();
    expect(await within(d).findByText("Thank you!")).toBeTruthy();
    await waitFor(() => expect(s.find("GET /guest/cards").length).toBeGreaterThan(0));

    // the card now shows the pending reward and no survey entry
    await click(within(d).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("With your next purchase: +2 stamps for the survey")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Take the survey" })).toBeNull();
  });

  it("skips optional questions without sending an answer (blank text included)", async () => {
    const s = server();
    renderApp({ route: "/cards/bus_1", server: s, cards: cardsState([surveyed()]) });
    await openByButton();
    const d = await dialog();
    await click(within(d).getByRole("button", { name: "5 of 5" }));
    await next(d);
    await click(within(d).getByRole("radio", { name: "Капучино" }));
    await next(d);
    await next(d);
    fireEvent.change(within(d).getByRole("textbox"), { target: { value: "   " } });
    await click(within(d).getByRole("button", { name: "Send" }));
    expect(s.find("POST /guest/customers/cus_1/survey-responses")[0]?.body).toEqual({
      surveyId: "srv_1",
      answers: [
        { questionId: "taste", rating: 5 },
        { questionId: "drink", choice: 0 },
      ],
    });
  });

  it("blocks sending while a required last question has no answer", async () => {
    const s = server();
    const { reward: _none, ...plain } = survey({ questions: [{ id: "more", kind: "text", text: "Что улучшить?", required: true }] });
    const only: GuestSurvey = plain;
    renderApp({ route: "/cards/bus_1", server: s, cards: cardsState([card({ survey: only })]) });
    await openByButton();
    const d = await dialog();
    expect(within(d).queryByText(/For your answers/)).toBeNull();
    fireEvent.change(within(d).getByRole("textbox"), { target: { value: "  " } });
    await click(within(d).getByRole("button", { name: "Send" }));
    expect(within(d).getByText("Answer this question to continue.")).toBeTruthy();
    expect(s.find("POST /guest/customers/cus_1/survey-responses")).toHaveLength(0);
  });

  it.each([
    ["answered", { status: 400, body: { error: { code: "VALIDATION_FAILED", message: "x", details: { field: "surveyId", reason: "answered" } } } }],
    ["notActive", { status: 400, body: { error: { code: "VALIDATION_FAILED", message: "x", details: { field: "surveyId", reason: "notActive" } } } }],
    ["FEATURE_NOT_IN_PLAN", { status: 403, body: { error: { code: "FEATURE_NOT_IN_PLAN", message: "x", details: { feature: "surveys" } } } }],
  ])("closes and refreshes the cards on %s", async (_name, reply) => {
    const s = server({ "POST /guest/customers/cus_1/survey-responses": () => reply, "GET /guest/cards": () => ({ body: { cards: [card()] } }) });
    renderApp({ route: "/cards/bus_1", server: s, cards: cardsState([surveyed({ questions: [{ id: "taste", kind: "rating", text: "Оцените вкус", required: true }] })]) });
    await openByButton();
    const d = await dialog();
    await click(within(d).getByRole("button", { name: "3 of 5" }));
    await click(within(d).getByRole("button", { name: "Send" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(s.find("GET /guest/cards").length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.queryByRole("button", { name: "Take the survey" })).toBeNull());
  });

  it("offers a retry on other errors and reuses the idempotency key", async () => {
    let calls = 0;
    const s = server({
      "POST /guest/customers/cus_1/survey-responses": () => {
        calls += 1;
        return calls === 1 ? { status: 500, body: errorBody("INTERNAL") } : created;
      },
    });
    renderApp({ route: "/cards/bus_1", server: s, cards: cardsState([surveyed({ questions: [{ id: "taste", kind: "rating", text: "Оцените вкус", required: true }] })]) });
    await openByButton();
    const d = await dialog();
    await click(within(d).getByRole("button", { name: "2 of 5" }));
    await click(within(d).getByRole("button", { name: "Send" }));
    await click(await within(d).findByRole("button", { name: "Retry" }));
    expect(await within(d).findByText("Thank you!")).toBeTruthy();
    const keys = s.find("POST /guest/customers/cus_1/survey-responses").map((c) => c.headers.get("Idempotency-Key"));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it("is a labelled dialog that closes and returns the focus to its button", async () => {
    renderApp({ route: "/cards/bus_1", server: server(), cards: cardsState([surveyed()]) });
    const open = await screen.findByRole("button", { name: "Take the survey" });
    open.focus();
    await click(open);
    const d = await dialog();
    expect(d.contains(document.activeElement)).toBe(true);
    await click(within(d).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Take the survey" }));
  });
});
