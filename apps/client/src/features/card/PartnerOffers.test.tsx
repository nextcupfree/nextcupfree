import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { GuestPartnerOffer } from "../../shared/types.ts";
import { card, cardsState, customer, errorBody, fakeServer, renderApp } from "../../test-utils.tsx";

type Handlers = Parameters<typeof fakeServer>[0];

const bakery = { id: "bus_2", name: "Пекарня B", branding: true, logoImageId: "img_bakery" };
const books = { id: "bus_3", name: "Книжный C", branding: false, logoImageId: "img_books" };

const offer = (overrides: Partial<GuestPartnerOffer> = {}): GuestPartnerOffer => ({
  partnerId: "ptn_1",
  business: bakery,
  text: "Свежие круассаны каждое утро",
  address: "ул. Ленина, 5",
  bonus: { amount: 2, counter: "stamps" },
  hasCard: false,
  ...overrides,
});
const booksOffer: GuestPartnerOffer = { partnerId: "ptn_2", business: books, text: "Скидка на книги о кофе", bonus: { amount: 25, counter: "points" }, hasCard: false };

const cardA = (partnerOffers: GuestPartnerOffer[] = [offer(), booksOffer]) => card({ partnerOffers });
const cardB = card({ business: bakery, customer: customer({ id: "cus_2", marker: "🐻 12", balances: { prg_1: { stamps: 1 } } }) });
const joined = { body: { businessId: "bus_2", cards: [cardA([offer({ hasCard: true }), booksOffer]), cardB] } };

const server = (handlers: Handlers = {}) =>
  fakeServer({
    "POST /guest/partner-offers/ptn_1/join": () => joined,
    ...handlers,
  });

const click = async (element: HTMLElement) => {
  await act(async () => {
    fireEvent.click(element);
  });
};
const block = (name = "Партнёры") => screen.findByRole("region", { name });
const validationFailed = (reason: string) => ({
  status: 400,
  body: { error: { code: "VALIDATION_FAILED", message: "VALIDATION_FAILED", details: { field: "partnerId", reason } } },
});

describe("PartnerOffers", () => {
  it("lists each offer with the logo when branded, name, text, address and bonus", async () => {
    const { container } = renderApp({ route: "/cards/bus_1", server: server(), cards: cardsState([cardA()]), locale: "ru" });
    const region = await block();
    expect(within(region).getByRole("heading", { name: "Партнёры" })).toBeTruthy();
    expect(within(region).getByRole("heading", { name: "Пекарня B" })).toBeTruthy();
    expect(within(region).getByText("Свежие круассаны каждое утро")).toBeTruthy();
    expect(within(region).getByText("ул. Ленина, 5")).toBeTruthy();
    expect(within(region).getByText("+2 отметки при первой покупке")).toBeTruthy();
    expect(within(region).getByRole("heading", { name: "Книжный C" })).toBeTruthy();
    expect(within(region).getByText("+25 баллов при первой покупке")).toBeTruthy();
    // a logo only with the partner's branding
    const logos = [...region.querySelectorAll("img")].map((img) => img.getAttribute("src"));
    expect(logos).toEqual(["/api/v1/images/img_bakery"]);
    expect(within(region).getAllByRole("button", { name: "Получить карту" })).toHaveLength(2);
    expect(container.querySelector(".ncf-card-page")).toBeTruthy();
  });

  it("speaks English", async () => {
    renderApp({ route: "/cards/bus_1", server: server(), cards: cardsState([cardA()]) });
    const region = await block("Partners");
    expect(within(region).getByText("+2 stamps with your first purchase")).toBeTruthy();
    expect(within(region).getAllByRole("button", { name: "Get the card" })).toHaveLength(2);
    expect(within(region).getByText(/The partner learns nothing about you/)).toBeTruthy();
    expect(within(region).getByRole("button", { name: "Hide" })).toBeTruthy();
  });

  it("«Получить карту» joins with an idempotency key, stores the cards and opens the partner's card", async () => {
    const s = server();
    const { router } = renderApp({ route: "/cards/bus_1", server: s, cards: cardsState([cardA()]), locale: "ru" });
    const region = await block();
    await click(within(region).getAllByRole("button", { name: "Получить карту" })[0]!);
    expect(await screen.findByRole("heading", { level: 1, name: "Пекарня B" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/cards/bus_2");
    expect(screen.getByText("🐻 12")).toBeTruthy();
    const [call] = s.find("POST /guest/partner-offers/ptn_1/join");
    expect(call?.body).toEqual({ customerId: "cus_1" });
    expect(call?.headers.get("Idempotency-Key")).toBeTruthy();
    expect(s.find("POST /guest/partner-offers/ptn_1/join")).toHaveLength(1);
    // back on A the offer opens the card now
    await act(async () => {
      await router.navigate("/cards/bus_1");
    });
    expect(within(await block()).getByRole("button", { name: "Открыть карту" })).toBeTruthy();
  });

  it("with a card at the partner «Открыть карту» only opens it", async () => {
    const s = server();
    const { router } = renderApp({ route: "/cards/bus_1", server: s, cards: cardsState([cardA([offer({ hasCard: true })]), cardB]), locale: "ru" });
    const region = await block();
    expect(within(region).queryByRole("button", { name: "Получить карту" })).toBeNull();
    await click(within(region).getByRole("button", { name: "Открыть карту" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Пекарня B" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/cards/bus_2");
    expect(s.find("POST /guest/partner-offers/ptn_1/join")).toHaveLength(0);
  });

  it("offers a retry on other errors and reuses the idempotency key", async () => {
    let calls = 0;
    const s = server({
      "POST /guest/partner-offers/ptn_1/join": () => {
        calls += 1;
        return calls === 1 ? { status: 500, body: errorBody("INTERNAL") } : joined;
      },
    });
    const { router } = renderApp({ route: "/cards/bus_1", server: s, cards: cardsState([cardA()]) });
    const region = await block("Partners");
    await click(within(region).getAllByRole("button", { name: "Get the card" })[0]!);
    await click(await within(region).findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/cards/bus_2"));
    const [first, second] = s.find("POST /guest/partner-offers/ptn_1/join");
    expect(first?.headers.get("Idempotency-Key")).toBeTruthy();
    expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
  });

  it("a new attempt after a final refusal gets a new idempotency key", async () => {
    const s = server({ "POST /guest/partner-offers/ptn_1/join": () => ({ status: 403, body: errorBody("FORBIDDEN") }) });
    renderApp({ route: "/cards/bus_1", server: s, cards: cardsState([cardA()]) });
    const region = await block("Partners");
    const join = () => within(region).getAllByRole("button", { name: "Get the card" })[0]!;
    await click(join());
    await waitFor(() => expect(s.find("POST /guest/partner-offers/ptn_1/join")).toHaveLength(1));
    expect(within(region).queryByRole("button", { name: "Retry" })).toBeNull();
    await click(join());
    await waitFor(() => expect(s.find("POST /guest/partner-offers/ptn_1/join")).toHaveLength(2));
    const [first, second] = s.find("POST /guest/partner-offers/ptn_1/join");
    expect(second?.headers.get("Idempotency-Key")).not.toBe(first?.headers.get("Idempotency-Key"));
  });

  it.each([
    ["an ended partnership", validationFailed("unknown")],
    ["a foreign Customer", { status: 404, body: errorBody("NOT_FOUND") }],
  ])("after %s says the offer is gone and refreshes the cards", async (_case, reply) => {
    const s = server({
      "POST /guest/partner-offers/ptn_1/join": () => reply,
      "GET /guest/cards": () => ({ body: { cards: [cardA([booksOffer])] } }),
    });
    const { router } = renderApp({ route: "/cards/bus_1", server: s, cards: cardsState([cardA()]), locale: "ru" });
    const region = await block();
    await click(within(region).getAllByRole("button", { name: "Получить карту" })[0]!);
    expect(await within(region).findByText("Это предложение больше не действует.")).toBeTruthy();
    await waitFor(() => expect(within(region).queryByRole("heading", { name: "Пекарня B" })).toBeNull());
    expect(s.find("GET /guest/cards").length).toBeGreaterThan(0);
    expect(router.state.location.pathname).toBe("/cards/bus_1");
  });

  it("«Скрыть» hides the block for this business on this device", async () => {
    const { unmount } = renderApp({ route: "/cards/bus_1", server: server(), cards: cardsState([cardA()]), locale: "ru" });
    await click(within(await block()).getByRole("button", { name: "Скрыть" }));
    expect(screen.queryByRole("region", { name: "Партнёры" })).toBeNull();
    expect(screen.getByText(/Вернуть их можно в настройках/)).toBeTruthy();
    expect(localStorage.getItem("ncf.partners.hidden.bus_1")).toBe("1");
    unmount();

    // still hidden on the next visit
    renderApp({ route: "/cards/bus_1", server: server(), cards: cardsState([cardA()]), locale: "ru" });
    await screen.findByRole("heading", { level: 1, name: "Кофейня A" });
    expect(screen.queryByRole("region", { name: "Партнёры" })).toBeNull();
    expect(screen.queryByText(/Вернуть их можно в настройках/)).toBeNull();
  });

  it("hiding at one business leaves the block of another", async () => {
    localStorage.setItem("ncf.partners.hidden.bus_9", "1");
    renderApp({ route: "/cards/bus_1", server: server(), cards: cardsState([cardA()]), locale: "ru" });
    expect(await block()).toBeTruthy();
  });

  it.each([
    ["no list", card()],
    ["an empty list", card({ partnerOffers: [] })],
  ])("shows no block with %s", async (_case, plain) => {
    renderApp({ route: "/cards/bus_1", server: server(), cards: cardsState([plain]), locale: "ru" });
    await screen.findByRole("heading", { level: 1, name: "Кофейня A" });
    expect(screen.queryByRole("region", { name: "Партнёры" })).toBeNull();
    expect(screen.queryByText(/Партнёр не узнает ничего о вас/)).toBeNull();
  });

  it("says the partner learns nothing and links to the policy section", async () => {
    renderApp({ route: "/cards/bus_1", server: server(), cards: cardsState([cardA()]), locale: "ru" });
    const region = await block();
    expect(within(region).getByText(/Партнёр не узнает ничего о вас/)).toBeTruthy();
    expect(within(region).getByRole("link", { name: "Как это устроено" }).getAttribute("href")).toBe("/privacy#partners");
  });
});
