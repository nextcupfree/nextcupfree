import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { card, customer, errorBody, fakeServer, meta, renderApp, stubCamera } from "../../test-utils.tsx";

const older = card({ customer: customer({ id: "cus_1", lastSeenAt: "2026-12-01T10:00:00Z" }) });
const newer = card({
  business: { id: "bus_2", name: "Пекарня B", branding: false },
  customer: customer({ id: "cus_2", marker: "🐻 12", pushReady: true, lastSeenAt: "2026-12-08T10:00:00Z", balances: { prg_1: { stamps: 0 } } }),
});

describe("MyCardsPage", () => {
  it("explains what to do without cards (no guest yet)", async () => {
    const server = fakeServer({ "GET /guest/cards": () => ({ status: 401, body: errorBody("UNAUTHENTICATED") }) });
    renderApp({ route: "/", server });
    expect(await screen.findByText("Your cards will appear here. Scan the QR code at the register.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Restore my cards" }).getAttribute("href")).toBe("/settings#recovery");
  });

  it.each([true, false])("offers the scanner only with a camera API (%s)", async (present) => {
    const restoreCamera = stubCamera(present);
    try {
      const server = fakeServer({ "GET /guest/cards": () => ({ body: { cards: [older] } }) });
      renderApp({ route: "/", server });
      await screen.findByText("Кофейня A");
      const link = screen.queryByRole("link", { name: "Scan a QR code" });
      expect(link?.getAttribute("href")).toBe(present ? "/scan" : undefined);
    } finally {
      restoreCamera();
    }
  });

  it("lists cards, most recently seen first", async () => {
    const server = fakeServer({
      "GET /guest/cards": () => ({ body: { cards: [older, newer] } }),
      "GET /guest/recovery": () => ({ body: { passkeys: [{ id: "pk_1", createdAt: "2026-12-01T10:00:00Z" }], social: [] } }),
    });
    renderApp({ route: "/", server });
    const items = await screen.findAllByRole("listitem");
    expect(within(items[0] as HTMLElement).getByText("Пекарня B")).toBeTruthy();
    expect(within(items[0] as HTMLElement).getByText(/Notifications on/)).toBeTruthy();
    expect(within(items[1] as HTMLElement).getByText("Кофейня A")).toBeTruthy();
    expect(within(items[1] as HTMLElement).getByRole("link").getAttribute("href")).toBe("/cards/bus_1");
  });

  it("offers restoring through a linked account without cards", async () => {
    const server = fakeServer({ "GET /meta": () => ({ body: { ...meta, socialProviders: ["telegram"] } }) });
    renderApp({ route: "/", server });
    expect(await screen.findByRole("group", { name: "Restore cards with" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Telegram" })).toBeTruthy();
  });

  it("does not nudge when an account is linked", async () => {
    const server = fakeServer({
      "GET /guest/cards": () => ({ body: { cards: [older] } }),
      "GET /guest/recovery": () => ({ body: { passkeys: [], social: [{ provider: "vk", linkedAt: "2026-12-01T10:00:00Z" }] } }),
    });
    renderApp({ route: "/", server });
    await screen.findByText("Кофейня A");
    await waitFor(() => expect(server.find("GET /guest/recovery")).toHaveLength(1));
    expect(screen.queryByRole("link", { name: "Save my cards" })).toBeNull();
  });

  it("suggests saving cards when there are Stamps and no recovery method", async () => {
    const server = fakeServer({
      "GET /guest/cards": () => ({ body: { cards: [older] } }),
      "GET /guest/recovery": () => ({ body: { passkeys: [], social: [] } }),
    });
    renderApp({ route: "/", server });
    expect(await screen.findByRole("link", { name: "Save my cards" })).toBeTruthy();
  });

  it("does not nudge when recovery is not implemented or already set up", async () => {
    const server = fakeServer({
      "GET /guest/cards": () => ({ body: { cards: [older] } }),
      "GET /guest/recovery": () => ({ status: 501, body: errorBody("NOT_IMPLEMENTED") }),
    });
    renderApp({ route: "/", server });
    await screen.findByText("Кофейня A");
    await waitFor(() => expect(server.find("GET /guest/recovery")).toHaveLength(1));
    expect(screen.queryByRole("link", { name: "Save my cards" })).toBeNull();
  });
});
