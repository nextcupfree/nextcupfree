import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { AppProviders } from "../../app/App.tsx";
import { routes } from "../../app/router.tsx";
import { card, customer, fakeServer, renderApp } from "../../test-utils.tsx";

const path = "POST /guest/bag-codes/use";
const refused = (status: number, code: string, details: Record<string, unknown>) => ({ status, body: { error: { code, message: "refused", details } } });
const stamped = card({ customer: customer({ balances: { prg_1: { stamps: 1 } } }) });
const success = { body: { businessId: "bus_1", cards: [stamped] } };

describe("BagCodePage", () => {
  it("uses the code once, drops it from the URL and opens the card", async () => {
    const server = fakeServer({ [path]: () => success, "GET /guest/cards": () => ({ body: { cards: [stamped] } }) });
    const router = createMemoryRouter(routes, { initialEntries: ["/bag?code=code1"] });
    render(
      <StrictMode>
        <AppProviders client={server.client} locale="en">
          <RouterProvider router={router} />
        </AppProviders>
      </StrictMode>,
    );
    await waitFor(() => expect(router.state.location.pathname).toBe("/cards/bus_1"));
    expect(router.state.location.search).toBe("");
    expect(server.find(path)).toHaveLength(1);
    expect(server.find(path)[0]?.body).toEqual({ code: "code1" });
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it.each([
    ["unknown", "The code is wrong. Scan it again."],
    ["used", "This code has already been used."],
    ["cancelled", "The business has cancelled this code."],
    ["expired", "The code has expired."],
    ["program", "The loyalty program is off right now. Keep the code and try later."],
  ])("explains the reason %s", async (reason, text) => {
    const server = fakeServer({ [path]: () => refused(400, "VALIDATION_FAILED", { field: "code", reason }) });
    const { router } = renderApp({ route: `/bag?code=c-${reason}`, server });
    expect(await screen.findByText(text)).toBeTruthy();
    expect(within(screen.getByRole("main")).getByRole("link", { name: "My cards" }).getAttribute("href")).toBe("/");
    expect(router.state.location.search).toBe("");
  });

  it.each([
    ["carryOver", /^Your card is full/],
    ["maxPerDay", /^That is enough stamps for today/],
    ["bagCodesPerDay", /^That is enough stamps for today/],
  ])("explains the limit %s", async (limit, text) => {
    const server = fakeServer({ [path]: () => refused(422, "LIMIT_EXCEEDED", { limit, allowed: 0 }) });
    renderApp({ route: `/bag?code=l-${limit}`, server });
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it("sends the code again on Retry after a failed request", async () => {
    let down = true;
    const server = fakeServer({
      [path]: () => (down ? refused(500, "INTERNAL", {}) : success),
      "GET /guest/cards": () => ({ body: { cards: [stamped] } }),
    });
    const { router } = renderApp({ route: "/bag?code=again", server });
    const retry = await screen.findByRole("button", { name: "Retry" });
    down = false;
    await userEvent.click(retry);
    await waitFor(() => expect(router.state.location.pathname).toBe("/cards/bus_1"));
    const calls = server.find(path);
    expect(calls.map((r) => r.body)).toEqual([{ code: "again" }, { code: "again" }]);
    // The same key: a lost answer is given again instead of "used".
    expect(calls[0]?.headers.get("idempotency-key")).toBeTruthy();
    expect(calls[1]?.headers.get("idempotency-key")).toBe(calls[0]?.headers.get("idempotency-key"));
  });

  it("asks the server again when the same code is scanned again without a reload", async () => {
    const later = card({ customer: customer({ balances: { prg_1: { stamps: 4 } } }) });
    let cards = [stamped];
    const server = fakeServer({ [path]: () => ({ body: { businessId: "bus_1", cards } }), "GET /guest/cards": () => ({ body: { cards } }) });
    const { router } = renderApp({ route: "/bag?code=twice", server });
    await waitFor(() => expect(router.state.location.pathname).toBe("/cards/bus_1"));
    cards = [later];
    await act(() => router.navigate("/bag?code=twice"));
    await waitFor(() => expect(router.state.location.pathname).toBe("/cards/bus_1"));
    // An answer kept from the first scan would bring the old balance back.
    expect(server.find(path)).toHaveLength(2);
  });

  it("explains a link without a code", async () => {
    const server = fakeServer();
    renderApp({ route: "/bag", server });
    expect(await screen.findByText("The code is wrong. Scan it again.")).toBeTruthy();
    expect(server.find(path)).toHaveLength(0);
  });
});
