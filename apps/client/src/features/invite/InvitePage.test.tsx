import { render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode } from "react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { AppProviders } from "../../app/App.tsx";
import { routes } from "../../app/router.tsx";
import { card, fakeServer, renderApp } from "../../test-utils.tsx";

const refused = (reason: string) => ({
  status: 400,
  body: { error: { code: "VALIDATION_FAILED", message: "refused", details: { field: "code", reason } } },
});

const friendCard = card({ referral: { status: "pending" } });

describe("InvitePage", () => {
  it("accepts once, drops the code from the URL and opens the new card", async () => {
    const server = fakeServer({
      "POST /guest/referrals/accept": () => ({ body: { businessId: "bus_1", cards: [friendCard] } }),
      "GET /guest/cards": () => ({ body: { cards: [friendCard] } }),
    });
    const router = createMemoryRouter(routes, { initialEntries: ["/invite?code=ABCD2345EFGH"] });
    render(
      <StrictMode>
        <AppProviders client={server.client} locale="en">
          <RouterProvider router={router} />
        </AppProviders>
      </StrictMode>,
    );
    await waitFor(() => expect(router.state.location.pathname).toBe("/cards/bus_1"));
    expect(router.state.location.search).toBe("");
    expect(server.find("POST /guest/referrals/accept")).toHaveLength(1);
    expect(server.find("POST /guest/referrals/accept")[0]?.body).toEqual({ code: "ABCD2345EFGH" });
    expect(router.state.historyAction).toBe("REPLACE");
  });

  it.each([
    ["unknown", "This invitation link is wrong or no longer works."],
    ["program", "This place does not take invitations right now."],
    ["own", "This is your own link: send it to your friends."],
    ["customer", "You already have a card here: invitations are for new guests."],
  ])("explains the reason %s", async (reason, text) => {
    const server = fakeServer({ "POST /guest/referrals/accept": () => refused(reason) });
    const { router } = renderApp({ route: `/invite?code=C-${reason}`, server });
    expect(await screen.findByText(text)).toBeTruthy();
    expect(within(screen.getByRole("main")).getByRole("link", { name: "My cards" }).getAttribute("href")).toBe("/");
    expect(router.state.location.search).toBe("");
  });

  it("speaks Russian", async () => {
    const server = fakeServer({ "POST /guest/referrals/accept": () => refused("customer") });
    renderApp({ route: "/invite?code=RU1", server, locale: "ru" });
    expect(await screen.findByText("У вас уже есть карта этого заведения: приглашения — для новых гостей.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Приглашение от друга" })).toBeTruthy();
  });

  it("shows a server error with a retry-free notice", async () => {
    const server = fakeServer({ "POST /guest/referrals/accept": () => ({ status: 500, body: { error: { code: "INTERNAL", message: "boom", details: {} } } }) });
    renderApp({ route: "/invite?code=ERR1", server });
    expect(await screen.findByRole("alert")).toBeTruthy();
  });

  it("explains a link without a code", async () => {
    const server = fakeServer();
    renderApp({ route: "/invite", server });
    expect(await screen.findByText("This invitation link is wrong or no longer works.")).toBeTruthy();
    expect(server.find("POST /guest/referrals/accept")).toHaveLength(0);
  });
});
