import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { card, cardsState, customer, docsProgram, fakeServer, renderApp, sseResponse } from "../../test-utils.tsx";

const offer = (over: Partial<{ id: string; amount: number; expiresAt: string }> = {}) => ({
  id: "ofr_1", programId: docsProgram.id, counter: "stamps", amount: 1, expiresAt: new Date(2099, 0, 6).toISOString(), ...over,
});
const withOffers = (...offers: ReturnType<typeof offer>[]) => cardsState([card({ customer: customer({ offers }) })]);

describe("OfferBlock", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the bonus with its last day, the day before the deadline", async () => {
    const { unmount } = renderApp({ route: "/cards/bus_1", cards: withOffers(offer()) });
    expect(await screen.findByText("Bonus +1 stamp: last day January 5")).toBeTruthy();
    expect(screen.getByText("Added with your next purchase.")).toBeTruthy();
    unmount();
    renderApp({ route: "/cards/bus_1", cards: withOffers(offer({ amount: 2 })), locale: "ru" });
    expect(await screen.findByText("Бонус +2 отметки: последний день 5 января")).toBeTruthy();
  });

  it("says that each purchase adds one of several bonuses", async () => {
    renderApp({ route: "/cards/bus_1", cards: withOffers(offer(), offer({ id: "ofr_2", amount: 2 })) });
    expect(await screen.findByText(/Each purchase adds one bonus/)).toBeTruthy();
  });

  // The card holds 6 without carry-over and an accrual adds up to 3.
  it.each([
    [1, "Added with your next purchase.", null],
    [3, "Added with your next purchase.", "If the card fills up, only the part that fits is added."],
    [5, "No room on the card for the bonus yet: it is added with a purchase after you get your reward.", null],
  ])("with %i stamps promises only what fits", async (stamps, text, note) => {
    const cards = cardsState([card({ customer: customer({ offers: [offer({ amount: 2 })], balances: { prg_1: { stamps } } }) })]);
    renderApp({ route: "/cards/bus_1", cards });
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.queryByText(/only the part that fits/)?.textContent ?? null).toBe(note);
  });

  it("is absent without offers and after the deadline", async () => {
    for (const cards of [withOffers(), withOffers(offer({ expiresAt: new Date(Date.now() - 1000).toISOString() }))]) {
      const { unmount } = renderApp({ route: "/cards/bus_1", cards });
      await screen.findByRole("heading", { name: "Кофейня A" });
      expect(screen.queryByRole("region", { name: "A bonus for you" })).toBeNull();
      unmount();
    }
  });

  it("goes away at the deadline on an open page", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderApp({ route: "/cards/bus_1", cards: withOffers(offer({ expiresAt: new Date(Date.now() + 60_000).toISOString() })) });
    expect(await screen.findByRole("region", { name: "A bonus for you" })).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(61_000));
    expect(screen.queryByRole("region", { name: "A bonus for you" })).toBeNull();
  });

  it("goes away with the accrual that used it", async () => {
    const server = fakeServer({
      "GET /guest/events": () =>
        sseResponse([{ id: "1", type: "accrual.created", data: { operation: { kind: "accrual" }, balance: 2, customer: customer({ balances: { prg_1: { stamps: 2 } } }) } }]),
    });
    renderApp({ route: "/cards/bus_1", server, cards: withOffers(offer()) });
    await screen.findByRole("img", { name: /2.*6/ });
    expect(screen.queryByRole("region", { name: "A bonus for you" })).toBeNull();
  });
});
