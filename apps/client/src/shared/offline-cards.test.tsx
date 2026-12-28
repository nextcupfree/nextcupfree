// The saved cards through the whole app: when they appear, when they give way and when they are erased.
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { business, card, cardsState, customer, docsProgram, errorBody, fakeServer, renderApp, type Reply } from "../test-utils.tsx";
import { readSavedCards, savedCardsKey, toSavedCard, writeSavedCards } from "./saved-cards.ts";

const savedAt = new Date(2026, 11, 28, 14, 5).getTime();
const notice = /No connection to the service\. Balance as of .*Dec.* 2:05|No connection to the service\. Balance as of .*Dec.* 14:05/;
const anyNotice = /No connection to the service/;
const noNetwork = (): Reply => {
  throw new TypeError("Failed to fetch");
};
const stamps = (filled: number) => card({ customer: customer({ balances: { prg_1: { stamps: filled } } }) });
const saveCard = () => writeSavedCards({ bus_1: toSavedCard(card(), savedAt) });
const savedStamps = () => readSavedCards()["bus_1"]?.customer.balances["prg_1"]?.["stamps"];

/** A server whose connection can be cut; `reply` answers `GET /guest/cards`. */
function server(reply: () => Reply | Promise<Reply>, more: Parameters<typeof fakeServer>[0] = {}) {
  return fakeServer({ "GET /guest/cards": reply, ...more });
}

function setOnline(value: boolean) {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(value);
  act(() => void window.dispatchEvent(new Event(value ? "online" : "offline")));
}

beforeEach(() => vi.spyOn(console, "warn").mockImplementation(() => undefined));
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("without a connection", () => {
  it("shows the saved card with its time and nothing that needs the server", async () => {
    saveCard();
    renderApp({ route: "/cards/bus_1", server: server(noNetwork) });
    expect(await screen.findByText(notice)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Кофейня A" })).toBeTruthy();
    expect(screen.getByText("🦊 47")).toBeTruthy();
    expect(screen.getByRole("img", { name: "3 of 6 stamps" })).toBeTruthy();
    expect(screen.getByRole("main").querySelectorAll("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("lists the saved cards", async () => {
    saveCard();
    renderApp({ route: "/", server: server(noNetwork) });
    expect(await screen.findByText(notice)).toBeTruthy();
    expect(screen.getByRole("listitem").textContent).toContain("Кофейня A");
  });

  it("keeps the error when nothing is saved", async () => {
    renderApp({ route: "/cards/bus_1", server: server(noNetwork) });
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText(anyNotice)).toBeNull();
  });

  it("does not hide a refusal of the server behind a saved card", async () => {
    saveCard();
    renderApp({ route: "/cards/bus_1", server: server(() => ({ status: 403, body: errorBody("FORBIDDEN") })) });
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("🦊 47")).toBeNull();
  });

  it.each([
    ["the card", "/cards/bus_1"],
    ["the list", "/"],
  ])("a refusal after a missing connection replaces the saved cards with the error: %s", async (_name, route) => {
    saveCard();
    let connected = false;
    renderApp({ route, server: server(() => (connected ? { status: 403, body: errorBody("FORBIDDEN") } : noNetwork())) });
    await screen.findByText(notice);
    connected = true;
    setOnline(true);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText(anyNotice)).toBeNull();
    expect(screen.queryByText("🦊 47")).toBeNull();
    expect(savedStamps()).toBe(3);
  });

  it("only adds the notice to an open card", async () => {
    renderApp({ route: "/cards/bus_1", server: server(noNetwork), cards: cardsState([card()], { updatedAt: { bus_1: savedAt } }) });
    await screen.findByText("🦊 47");
    expect(screen.queryByText(anyNotice)).toBeNull();
    setOnline(false);
    expect(await screen.findByText(notice)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Show my code" })).toBeTruthy();
  });
});

describe("a slow answer", () => {
  it("shows the saved card after 2 seconds and the fresh one when it comes", async () => {
    vi.useFakeTimers();
    saveCard();
    let answer!: (reply: Reply) => void;
    renderApp({ route: "/cards/bus_1", server: server(() => new Promise((resolve) => (answer = resolve))) });
    await act(() => vi.advanceTimersByTimeAsync(1_900));
    expect(screen.queryByText("🦊 47")).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(200));
    expect(screen.getByText(notice)).toBeTruthy();
    answer({ body: { cards: [stamps(5)] } });
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(screen.queryByText(anyNotice)).toBeNull();
    expect(screen.getByRole("img", { name: "5 of 6 stamps" })).toBeTruthy();
    expect(savedStamps()).toBe(5);
  });
});

describe("when the connection is back", () => {
  it.each([
    ["the browser says so", () => setOnline(true)],
    ["the guest returns to the tab", () => act(() => void document.dispatchEvent(new Event("visibilitychange")))],
    ["the guest retries", () => void fireEvent.click(screen.getByRole("button", { name: "Retry" }))],
  ])("loads the cards again: %s", async (_name, back) => {
    saveCard();
    let connected = false;
    renderApp({ route: "/cards/bus_1", server: server(() => (connected ? { body: { cards: [stamps(4)] } } : noNetwork())) });
    await screen.findByText(notice);
    connected = true;
    back();
    expect(await screen.findByRole("img", { name: "4 of 6 stamps" })).toBeTruthy();
    expect(screen.queryByText(anyNotice)).toBeNull();
  });

  it("a late failure does not replace a newer answer", async () => {
    let fail!: () => void;
    let calls = 0;
    const slow = server(() => (++calls === 1 ? new Promise<Reply>((_, reject) => (fail = () => reject(new TypeError("late")))) : { body: { cards: [stamps(4)] } }));
    const { router } = renderApp({ route: "/", server: slow });
    await waitFor(() => expect(calls).toBe(1));
    await act(() => router.navigate("/settings"));
    await waitFor(() => expect(savedStamps()).toBe(4));
    await act(async () => fail());
    await act(() => router.navigate("/"));
    expect(await screen.findByText("Кофейня A")).toBeTruthy();
    expect(screen.queryByText(anyNotice)).toBeNull();
  });
});

describe("saving", () => {
  it("adds a Scan to the cards saved before", async () => {
    saveCard();
    const other = { ...business, id: "bus_2", name: "Пекарня B" };
    const scanned = { scan: {}, business: other, customer: customer({ id: "cus_2" }), programs: [docsProgram] };
    renderApp({ route: "/q/code", server: server(noNetwork, { "POST /guest/scan": () => ({ body: scanned }) }) });
    await screen.findByRole("heading", { name: "Пекарня B" });
    await waitFor(() => expect(Object.keys(readSavedCards()).sort()).toEqual(["bus_1", "bus_2"]));
  });
});

describe("erasing", () => {
  it("drops the saved cards when the server does not know the guest", async () => {
    saveCard();
    renderApp({ route: "/", server: server(() => ({ status: 401, body: errorBody("UNAUTHENTICATED") })) });
    expect(await screen.findByText(/Your cards will appear here/)).toBeTruthy();
    expect(localStorage.getItem(savedCardsKey)).toBeNull();
  });

  it("follows an erase in another tab, also for an answer still on its way", async () => {
    let answer!: (reply: Reply) => void;
    const late = server(() => new Promise((resolve) => (answer = resolve)));
    renderApp({ route: "/", server: late, cards: cardsState([card()]) });
    await screen.findByText("Кофейня A");
    localStorage.removeItem(savedCardsKey);
    act(() => void window.dispatchEvent(new StorageEvent("storage", { key: savedCardsKey, newValue: null })));
    expect(screen.queryByText("Кофейня A")).toBeNull();
    await act(async () => answer({ body: { cards: [card()] } }));
    expect(screen.queryByText("Кофейня A")).toBeNull();
    expect(localStorage.getItem(savedCardsKey)).toBeNull();
  });
});
