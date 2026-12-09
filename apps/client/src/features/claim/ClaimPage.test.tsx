import { render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { routes } from "../../app/router.tsx";
import { AppProviders } from "../../app/App.tsx";
import { card, customer, fakeServer, renderApp } from "../../test-utils.tsx";

const refused = (reason: string) => ({
  status: 400,
  body: { error: { code: "VALIDATION_FAILED", message: "refused", details: { field: "token", reason } } },
});

const claimed = card({ customer: customer({ balances: { prg_1: { stamps: 4 } } }) });

describe("ClaimPage", () => {
  it("claims once, drops the token from the URL and opens the card", async () => {
    const server = fakeServer({
      "POST /guest/card-imports/claim": () => ({ body: { businessId: "bus_1", cards: [claimed] } }),
      "GET /guest/cards": () => ({ body: { cards: [claimed] } }),
    });
    const router = createMemoryRouter(routes, { initialEntries: ["/claim?token=tok1"] });
    render(
      <StrictMode>
        <AppProviders client={server.client} locale="en">
          <RouterProvider router={router} />
        </AppProviders>
      </StrictMode>,
    );
    await waitFor(() => expect(router.state.location.pathname).toBe("/cards/bus_1"));
    expect(router.state.location.search).toBe("");
    expect(server.find("POST /guest/card-imports/claim")).toHaveLength(1);
    expect(server.find("POST /guest/card-imports/claim")[0]?.body).toEqual({ token: "tok1" });
    // The history has no entry with the token.
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it.each([
    ["unknown", "The link was already used or is wrong."],
    ["used", "The link was already used or is wrong."],
    ["expired", "The link has expired: ask the business for a new one."],
    ["program", "The loyalty program is off right now."],
  ])("explains the reason %s", async (reason, text) => {
    const server = fakeServer({ "POST /guest/card-imports/claim": () => refused(reason) });
    const { router } = renderApp({ route: `/claim?token=t-${reason}`, server });
    expect(await screen.findByText(text)).toBeTruthy();
    expect(within(screen.getByRole("main")).getByRole("link", { name: "My cards" }).getAttribute("href")).toBe("/");
    expect(router.state.location.search).toBe("");
  });

  it("explains a link without a token", async () => {
    const server = fakeServer();
    renderApp({ route: "/claim", server });
    expect(await screen.findByText("The link was already used or is wrong.")).toBeTruthy();
    expect(server.find("POST /guest/card-imports/claim")).toHaveLength(0);
  });
});
