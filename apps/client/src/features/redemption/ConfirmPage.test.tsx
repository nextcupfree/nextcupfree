import { render, screen, waitFor, within } from "@testing-library/react";
import { StrictMode } from "react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { describe, expect, it } from "vitest";
import { AppProviders } from "../../app/App.tsx";
import { routes } from "../../app/router.tsx";
import { card, cardsState, customer, errorBody, fakeServer, pointsProgram, renderApp } from "../../test-utils.tsx";
import type { Redemption } from "../../shared/types.ts";

const redemption: Redemption = {
  id: "rdm_1",
  customerId: "cus_1",
  programId: "prg_1",
  kind: "reward",
  rewardId: "free-coffee",
  counter: "stamps",
  cost: 6,
  status: "confirmed",
  requestedAt: "2026-12-08T10:00:00Z",
  expiresAt: "2026-12-08T10:05:00Z",
};

describe("ConfirmPage", () => {
  it("confirms once with the token, strips it from the URL and links to the card", async () => {
    const server = fakeServer({
      "POST /guest/redemptions/rdm_1/confirm": () => ({ body: { redemption } }),
      "GET /guest/cards": () => ({ body: { cards: [card()] } }),
    });
    const router = createMemoryRouter(routes, { initialEntries: ["/redemptions/rdm_1?confirmToken=tok1"] });
    render(
      <StrictMode>
        <AppProviders client={server.client} locale="en" initialCards={cardsState([card()])}>
          <RouterProvider router={router} />
        </AppProviders>
      </StrictMode>,
    );
    expect(await screen.findByText("Redemption confirmed: “Бесплатный кофе”. Show this screen to the cashier.")).toBeTruthy();
    expect(server.find("POST /guest/redemptions/rdm_1/confirm")).toHaveLength(1);
    expect(server.find("POST /guest/redemptions/rdm_1/confirm")[0]?.body).toEqual({ token: "tok1" });
    expect(router.state.location.search).toBe("");
    expect(screen.getByRole("link", { name: "Back to the card" }).getAttribute("href")).toBe("/cards/bus_1");
  });

  // VALIDATION_FAILED: the protocol's answer for an expired or cancelled Redemption.
  it.each(["UNAUTHENTICATED", "FORBIDDEN", "NOT_FOUND", "VALIDATION_FAILED"])("explains an expired or used link (%s)", async (code) => {
    const status = ({ NOT_FOUND: 404, FORBIDDEN: 403, UNAUTHENTICATED: 401, VALIDATION_FAILED: 400 } as Record<string, number>)[code] ?? 400;
    const server = fakeServer({ "POST /guest/redemptions/rdm_2/confirm": () => ({ status, body: errorBody(code) }) });
    renderApp({ route: `/redemptions/rdm_2?confirmToken=tok-${code}`, server, cards: cardsState([card()]) });
    expect(await screen.findByText("The link has expired or was already used.")).toBeTruthy();
  });

  it("confirms a points discount", async () => {
    const { rewardId: _reward, ...rest } = redemption;
    const discount: Redemption = { ...rest, kind: "discount", counter: "points", cost: 240, receiptAmount: 49990 };
    const points = card({ customer: customer({ balances: { prg_1: { points: 500 } } }), programs: [pointsProgram] });
    const server = fakeServer({
      "POST /guest/redemptions/rdm_1/confirm": () => ({ body: { redemption: discount } }),
      "GET /guest/cards": () => ({ body: { cards: [points] } }),
    });
    renderApp({ route: "/redemptions/rdm_1?confirmToken=tok-discount", server, cards: cardsState([points]), locale: "ru" });
    const text = await screen.findByText(/Скидка подтверждена/);
    expect(text.textContent?.replace(/\s/g, " ")).toBe("Скидка подтверждена: 240 ₽ баллами на чек 499,90 ₽. Покажите экран кассиру.");
  });

  it("shows an insufficient balance", async () => {
    const server = fakeServer({ "POST /guest/redemptions/rdm_3/confirm": () => ({ status: 422, body: errorBody("INSUFFICIENT_BALANCE") }) });
    renderApp({ route: "/redemptions/rdm_3?confirmToken=tok3", server, cards: cardsState([card()]) });
    expect(await screen.findByText("Not enough on the balance.")).toBeTruthy();
  });

  it("retries a failed request with the same token", async () => {
    let calls = 0;
    const server = fakeServer({
      "POST /guest/redemptions/rdm_4/confirm": () => {
        calls += 1;
        return calls === 1 ? { status: 500, body: errorBody("INTERNAL") } : { body: { redemption: { ...redemption, id: "rdm_4" } } };
      },
    });
    renderApp({ route: "/redemptions/rdm_4?confirmToken=tok4", server, cards: cardsState([card()]) });
    (await screen.findByRole("button", { name: "Retry" })).click();
    await screen.findByText(/Redemption confirmed/);
    expect(server.find("POST /guest/redemptions/rdm_4/confirm").map((c) => c.body)).toEqual([{ token: "tok4" }, { token: "tok4" }]);
  });

  it("never offers to confirm without a token", async () => {
    const server = fakeServer();
    renderApp({ route: "/redemptions/rdm_5", server, cards: cardsState([card()]) });
    expect(await screen.findByText("To confirm the redemption, tap the notification we sent you.")).toBeTruthy();
    expect(within(screen.getByRole("main")).queryByRole("button")).toBeNull();
    await waitFor(() => expect(server.calls.some((c) => c.path.includes("confirm"))).toBe(false));
  });
});
