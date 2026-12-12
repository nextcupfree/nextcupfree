import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { business, card, cardsState, customer, fakeServer, renderApp, sseResponse } from "../../test-utils.tsx";

type Handlers = Parameters<typeof fakeServer>[0];
const afterAccrual = (kind = "accrual", handlers: Handlers = {}) =>
  fakeServer({
    "GET /guest/events": () =>
      sseResponse([{ id: "1", type: "accrual.created", data: { operation: { kind }, balance: 4, customer: customer({ balances: { prg_1: { stamps: 4 } } }) } }]),
    ...handlers,
  });
const accepted = { "POST /guest/customers/cus_1/feedback": () => ({ status: 201, body: { id: "fbk_1", createdAt: "2026-12-10T10:00:00Z" } }) };
const form = () => screen.findByRole("form", { name: "Feedback to the owner" });

afterEach(() => {
  localStorage.clear();
});

describe("FeedbackPrompt", () => {
  it("asks after an accrual and sends the rating with the trimmed text", async () => {
    const server = afterAccrual("accrual", accepted);
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([card()]) });
    const f = await form();
    expect(within(f).getByText("How was it?")).toBeTruthy();
    const send = within(f).getByRole("button", { name: "Send" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.click(within(f).getByRole("radio", { name: "4 of 5" }));
    fireEvent.change(within(f).getByLabelText("Comment for the owner (optional)"), { target: { value: "  Вкусно  " } });
    expect(within(f).getByText("10 / 1000")).toBeTruthy();
    await act(async () => send.click());
    expect(server.find("POST /guest/customers/cus_1/feedback")[0]?.body).toEqual({ rating: 4, text: "Вкусно" });
    expect(await screen.findByText("Thank you! Only the owner will read it.")).toBeTruthy();
  });

  it("sends a rating without text", async () => {
    const server = afterAccrual("accrual", accepted);
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([card()]) });
    const f = await form();
    fireEvent.click(within(f).getByRole("radio", { name: "5 of 5" }));
    await act(async () => within(f).getByRole("button", { name: "Send" }).click());
    expect(server.find("POST /guest/customers/cus_1/feedback")[0]?.body).toEqual({ rating: 5 });
  });

  describe("reasons", () => {
    const open = async () => {
      const server = afterAccrual("accrual", accepted);
      renderApp({ route: "/cards/bus_1", server, cards: cardsState([card()]) });
      const f = await form();
      const star = (n: number) => fireEvent.click(within(f).getByRole("radio", { name: `${n} of 5` }));
      const reason = (name: string) => within(f).getByRole("button", { name });
      const send = async () => {
        await act(async () => within(f).getByRole("button", { name: "Send" }).click());
        return server.find("POST /guest/customers/cus_1/feedback")[0]?.body;
      };
      return { f, star, reason, send };
    };

    it("are asked after a star, with a question by rating", async () => {
      const { f, star } = await open();
      expect(within(f).queryByRole("group", { name: /liked|wrong/ })).toBeNull();
      star(3);
      expect(within(within(f).getByRole("group", { name: "What went wrong? (optional)" })).getAllByRole("button")).toHaveLength(6);
      star(4);
      expect(within(f).getByRole("group", { name: "What did you like? (optional)" })).toBeTruthy();
    });

    it("are sent in the protocol order, a second press removes one", async () => {
      const { star, reason, send } = await open();
      star(2);
      for (const name of ["Price", "Speed", "Taste"]) fireEvent.click(reason(name));
      expect(reason("Speed").getAttribute("aria-pressed")).toBe("true");
      fireEvent.click(reason("Taste"));
      expect(reason("Taste").getAttribute("aria-pressed")).toBe("false");
      expect(await send()).toEqual({ rating: 2, reasons: ["speed", "price"] });
    });

    it("stay within low or high ratings and are cleared between them", async () => {
      const { star, reason, send } = await open();
      star(5);
      fireEvent.click(reason("Taste"));
      star(4);
      expect(reason("Taste").getAttribute("aria-pressed")).toBe("true");
      star(3);
      expect(reason("Taste").getAttribute("aria-pressed")).toBe("false");
      expect(await send()).toEqual({ rating: 3 });
    });
  });

  it("explains the daily limit", async () => {
    const server = afterAccrual("accrual", {
      "POST /guest/customers/cus_1/feedback": () => ({
        status: 422,
        body: { error: { code: "LIMIT_EXCEEDED", message: "limit", details: { limit: "feedback", retryAfterSeconds: 3600 } } },
      }),
    });
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([card()]), locale: "ru" });
    const f = await screen.findByRole("form", { name: "Отзыв владельцу" });
    fireEvent.click(within(f).getByRole("radio", { name: "2 из 5" }));
    await act(async () => within(f).getByRole("button", { name: "Отправить" }).click());
    expect(await screen.findByText("Можно отправить один отзыв в сутки.")).toBeTruthy();
  });

  it("keeps the public review link whatever the rating", async () => {
    const reviewed = cardsState([card({ business: { ...business, attrs: { public: { reviewUrl: "https://yandex.ru/maps/org/1" } } } })]);
    renderApp({ route: "/cards/bus_1", server: afterAccrual("accrual", accepted), cards: reviewed });
    const f = await form();
    fireEvent.click(within(f).getByRole("radio", { name: "1 of 5" }));
    await act(async () => within(f).getByRole("button", { name: "Send" }).click());
    await screen.findByText("Thank you! Only the owner will read it.");
    expect(screen.getByRole("link", { name: "Leave a review on Yandex Maps" })).toBeTruthy();
  });

  it("is not offered after welcome Stamps, but «Write to the owner» opens it", async () => {
    renderApp({ route: "/cards/bus_1", server: afterAccrual("welcome", accepted), cards: cardsState([card()]) });
    await screen.findByRole("img", { name: /4.*6/ });
    expect(screen.queryByRole("form", { name: "Feedback to the owner" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Write to the owner" }));
    expect(await form()).toBeTruthy();
  });

  it("can be hidden", async () => {
    renderApp({ route: "/cards/bus_1", server: afterAccrual(), cards: cardsState([card()]) });
    const f = await form();
    fireEvent.click(within(f).getByRole("button", { name: "Hide the form" }));
    expect(screen.queryByRole("form", { name: "Feedback to the owner" })).toBeNull();
  });
});
