import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { business, card, cardsState, customer, fakeServer, renderApp } from "../../test-utils.tsx";

describe("CardPage", () => {
  it("shows the marker and the stamps of the docs program example", async () => {
    renderApp({ route: "/cards/bus_1", cards: cardsState([card()]) });
    expect(await screen.findByRole("heading", { name: "Кофейня A" })).toBeTruthy();
    expect(screen.getByText("🦊 47")).toBeTruthy();
    expect(screen.getByRole("img", { name: /3.*6/ })).toBeTruthy();
  });

  it("shows the push hint until the Customer is push-ready", async () => {
    const { unmount } = renderApp({ route: "/cards/bus_1", cards: cardsState([card()]) });
    expect(await screen.findByText("To get a reward, turn on notifications.")).toBeTruthy();
    unmount();
    renderApp({ route: "/cards/bus_1", cards: cardsState([card({ customer: customer({ pushReady: true }) })]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect(screen.queryByText("To get a reward, turn on notifications.")).toBeNull();
  });

  it("applies a valid brand color only", async () => {
    const branded = card({ business: { ...business, attrs: { public: { brandColor: "#1D4ED8" } } } });
    const { container, unmount } = renderApp({ route: "/cards/bus_1", cards: cardsState([branded]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect((container.querySelector(".ncf-card-page") as HTMLElement).style.getPropertyValue("--ncf-color-accent").toLowerCase()).toBe("#1d4ed8");
    unmount();
    const invalid = card({ business: { ...business, attrs: { public: { brandColor: "red" } } } });
    const second = renderApp({ route: "/cards/bus_1", cards: cardsState([invalid]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect((second.container.querySelector(".ncf-card-page") as HTMLElement).style.getPropertyValue("--ncf-color-accent")).toBe("");
  });

  it("loads cards when opened directly and reports an unknown business", async () => {
    const server = fakeServer({ "GET /guest/cards": () => ({ body: { cards: [card()] } }) });
    renderApp({ route: "/cards/bus_x", server });
    expect(await screen.findByText("Card not found. Scan the QR code at the register.")).toBeTruthy();
    expect(server.find("GET /guest/cards")).toHaveLength(1);
  });
});

describe("Guest code", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the Guest code and refreshes it before it expires", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const expires = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();
    let n = 0;
    const server = fakeServer({
      "GET /guest/code": () => {
        n += 1;
        return { body: { code: `GC${n}`, expiresAt: expires(5 * 60_000) } };
      },
    });
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([card()]) });
    (await screen.findByRole("button", { name: "Show my code" })).click();
    expect(await screen.findByRole("img", { name: "Guest code for the cashier" })).toBeTruthy();
    expect(server.find("GET /guest/code")).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000 - 9_000);
    });
    expect(server.find("GET /guest/code")).toHaveLength(2);
  });
});
