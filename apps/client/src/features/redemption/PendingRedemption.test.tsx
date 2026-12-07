import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { card, cardsState, customer, errorBody, fakeServer, renderApp, sseResponse } from "../../test-utils.tsx";
import type { Redemption } from "../../shared/types.ts";

function redemption(status: Redemption["status"], overrides: Partial<Redemption> = {}): Redemption {
  return {
    id: "rdm_1",
    customerId: "cus_1",
    programId: "prg_1",
    rewardId: "free-coffee",
    counter: "stamps",
    cost: 6,
    status,
    requestedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
    ...overrides,
  };
}

const ready = card({ customer: customer({ pushReady: true, balances: { prg_1: { stamps: 6 } } }), marketingConsent: true });

describe("PendingRedemption", () => {
  it("shows the waiting banner and resends with a cooldown", async () => {
    const server = fakeServer({ "POST /commands/redemption.resend": () => ({ body: { redemption: redemption("pending") } }) });
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([ready], { redemptions: { cus_1: redemption("pending") } }) });
    expect(await screen.findByText("We sent you a notification. Tap it to confirm redeeming 6 stamps for “Бесплатный кофе”.")).toBeTruthy();
    expect(screen.getByText(/[45]:\d\d left/)).toBeTruthy();
    const resend = screen.getByRole("button", { name: "Send again" }) as HTMLButtonElement;
    await userEvent.click(resend);
    expect(await screen.findByText("Sent again.")).toBeTruthy();
    expect(server.find("POST /commands/redemption.resend")[0]?.body).toEqual({ redemptionId: "rdm_1" });
    expect(resend.disabled).toBe(true);
  });

  it("explains PUSH_REQUIRED on resend", async () => {
    const server = fakeServer({ "POST /commands/redemption.resend": () => ({ status: 409, body: errorBody("PUSH_REQUIRED") }) });
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([ready], { redemptions: { cus_1: redemption("pending") } }) });
    await userEvent.click(await screen.findByRole("button", { name: "Send again" }));
    expect(await screen.findByText("Notifications do not work on this device. Turn them on again on the card.")).toBeTruthy();
  });

  it("switches to success when the guest event stream reports the confirmation", async () => {
    const server = fakeServer({
      "GET /guest/events": () =>
        sseResponse([
          { id: "1", type: "redemption.requested", data: { redemption: redemption("pending"), customer: ready.customer } },
          { id: "2", type: "redemption.confirmed", data: { redemption: redemption("confirmed"), customer: customer({ pushReady: true, balances: { prg_1: { stamps: 0 } } }), balance: 0 } },
        ]),
    });
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([ready]) });
    await waitFor(() => expect(screen.getByText("Redemption confirmed: “Бесплатный кофе”. Show this screen to the cashier.")).toBeTruthy());
  });

  it("reports an expired redemption and can be dismissed", async () => {
    renderApp({ route: "/cards/bus_1", cards: cardsState([ready], { redemptions: { cus_1: redemption("expired") } }) });
    expect(await screen.findByText("The redemption was cancelled.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("The redemption was cancelled.")).toBeNull();
  });
});
