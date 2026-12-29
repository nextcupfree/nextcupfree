import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { CustomerPack } from "../../shared/types.ts";
import { toSavedCard, writeSavedCards } from "../../shared/saved-cards.ts";
import { card, cardsState, customer, errorBody, fakeServer, renderApp, sseResponse } from "../../test-utils.tsx";

const pack = (over: Partial<CustomerPack> = {}): CustomerPack => ({
  id: "ppk_1", title: "10 кофе", units: 10, left: 7, price: { amount: 160000, currency: "RUB" }, status: "active", createdAt: "2026-12-29T10:00:00Z", ...over,
});
const withPacks = (...packs: CustomerPack[]) => card({ customer: customer({ packs }) });
const recovery = (body: object = { passkeys: [], social: [] }) => ({ "GET /guest/recovery": () => ({ body }) });
const entry = (over: object) => ({ id: "pen_1", packId: "ppk_1", title: "10 кофе", kind: "sale", units: 10, createdAt: "2026-12-29T10:00:00Z", ...over });
const block = () => screen.findByRole("region", { name: "Prepaid packs" });

describe("Prepaid packs on the card", () => {
  it("shows what is left and asks a guest without recovery to set it up", async () => {
    renderApp({ route: "/cards/bus_1", server: fakeServer(recovery()), cards: cardsState([withPacks(pack(), pack({ id: "ppk_2", title: "5 обедов", units: 5, left: 5 }))]) });
    const items = within(await block()).getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual(["10 кофе7 of 10 left", "5 обедов5 of 5 left"]);
    expect((await screen.findByRole("link", { name: "set up card recovery" })).getAttribute("href")).toBe("/settings#recovery");
  });

  it("does not ask when a recovery method is set or nothing is left", async () => {
    const withEmail = fakeServer(recovery({ passkeys: [], social: [], email: "a***@example.com" }));
    const { unmount } = renderApp({ route: "/cards/bus_1", server: withEmail, cards: cardsState([withPacks(pack())]) });
    await block();
    await waitFor(() => expect(withEmail.find("GET /guest/recovery").length).toBeGreaterThan(0));
    expect(screen.queryByRole("link", { name: "set up card recovery" })).toBeNull();
    unmount();
    renderApp({ route: "/cards/bus_1", server: fakeServer(recovery()), cards: cardsState([withPacks(pack({ left: 0, status: "used" }))]) });
    expect((await block()).textContent).toContain("0 of 10 left");
    expect(screen.queryByRole("link", { name: "set up card recovery" })).toBeNull();
  });

  it("is absent without packs", async () => {
    renderApp({ route: "/cards/bus_1", cards: cardsState([card()]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect(screen.queryByRole("region", { name: "Prepaid packs" })).toBeNull();
  });

  it("opens the history and retries after an error", async () => {
    let fails = true;
    const server = fakeServer({
      ...recovery(),
      "GET /guest/customers/cus_1/pack-entries": () =>
        fails
          ? { status: 500, body: errorBody("INTERNAL") }
          : { body: { entries: [entry({ id: "pen_4", kind: "undo", units: 2 }), entry({ id: "pen_3", kind: "use", units: -2 }), entry({ id: "pen_2", kind: "undo", units: -10 }), entry({})] } },
    });
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([withPacks(pack())]) });
    await userEvent.click(within(await block()).getByRole("button", { name: "Pack history" }));
    const alert = await screen.findByRole("alert");
    fails = false;
    await userEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    const list = await screen.findByRole("list", { name: "Pack history" });
    const texts = within(list).getAllByRole("listitem").map((i) => i.firstChild?.textContent);
    expect(texts).toEqual(["Use undone +2, 10 кофе", "Used −2, 10 кофе", "Purchase cancelled −10, 10 кофе", "Purchase +10, 10 кофе"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("follows a write-off at the register without asking for a review", async () => {
    const data = { customer: customer({ packs: [pack({ left: 6 })] }), pack: {}, entry: entry({ kind: "use", units: -1 }) };
    const server = fakeServer({ ...recovery(), "GET /guest/events": () => sseResponse([{ id: "e1", type: "pack.changed", data }]) });
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([withPacks(pack())]) });
    expect(await screen.findByText("6 of 10 left")).toBeTruthy();
    // One block, not a second copy next to the old one.
    expect(screen.getAllByRole("region", { name: "Prepaid packs" })).toHaveLength(1);
    expect(document.querySelector(".ncf-feedback")).toBeNull();
  });

  it("is on the saved card without a connection", async () => {
    writeSavedCards({ bus_1: toSavedCard(withPacks(pack()), Date.now()) });
    const server = fakeServer({
      "GET /guest/cards": () => {
        throw new TypeError("Failed to fetch");
      },
    });
    renderApp({ route: "/cards/bus_1", server });
    expect(within(await block()).getByText("7 of 10 left")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Pack history" })).toBeNull();
    localStorage.clear();
  });
});
