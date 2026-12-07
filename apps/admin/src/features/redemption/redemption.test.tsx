import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cashierSession, customer, docsProgram, errorBody, fakeServer, feedScan, location, redemption, register, renderApp, sseResponse, type Handler } from "../../test-utils.tsx";
import { countdown } from "./countdown.ts";

const full = (overrides = {}) => customer({ balances: { prg_1: { stamps: 6 } }, pushReady: true, ...overrides });

function panelServer(c = full(), extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/register/reg_1": () => ({ body: register() }),
    "GET /entities/location/loc_1": () => ({ body: location() }),
    "GET /entities/program": () => ({ body: { items: [docsProgram()] } }),
    "GET /registers/reg_1/scans": () => ({ body: { items: [feedScan({ customer: c })] } }),
    ...extra,
  });
}

async function openPanel(server: ReturnType<typeof panelServer>) {
  renderApp({ route: "/registers/reg_1?customer=cus_1", session: cashierSession(), server });
  return screen.findByRole("region", { name: "Customer 🦊 47" });
}

describe("Customer panel: redemption", () => {
  it("shows how many stamps are missing and no button", async () => {
    await openPanel(panelServer(customer({ balances: { prg_1: { stamps: 4 } }, pushReady: true })));
    expect(screen.getByText("Бесплатный кофе: 2 more stamps needed")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Redeem/ })).toBeNull();
  });

  it("blocks redemption until the guest is push-ready", async () => {
    await openPanel(panelServer(full({ pushReady: false })));
    expect((screen.getByRole("button", { name: "Redeem “Бесплатный кофе”" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/must turn on notifications/)).toBeTruthy();
  });

  it("requests a Redemption at this Register and waits for the guest", async () => {
    const server = panelServer(full(), { "POST /commands/redemption.request": () => ({ body: { redemption: redemption() } }) });
    await openPanel(server);
    await userEvent.click(screen.getByRole("button", { name: "Redeem “Бесплатный кофе”" }));
    expect(await screen.findByText("Waiting for the guest to confirm…")).toBeTruthy();
    expect(screen.getByText(/left$/)).toBeTruthy();
    expect(server.find("POST /commands/redemption.request")[0]?.body).toEqual({ customerId: "cus_1", programId: "prg_1", rewardId: "free-coffee", registerId: "reg_1" });
  });

  it.each([
    ["PUSH_REQUIRED", "The guest has not turned on notifications yet, so the reward cannot be redeemed."],
    ["INSUFFICIENT_BALANCE", "Not enough stamps for the reward."],
  ])("explains a refused request (%s)", async (code, text) => {
    await openPanel(panelServer(full(), { "POST /commands/redemption.request": () => ({ status: 422, body: errorBody(code) }) }));
    await userEvent.click(screen.getByRole("button", { name: "Redeem “Бесплатный кофе”" }));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Redeem “Бесплатный кофе”" })).toBeTruthy();
  });

  it("sends the notification again without extending the time", async () => {
    const pending = redemption({ expiresAt: new Date(Date.now() + 125_000).toISOString() });
    const server = panelServer(full(), {
      "GET /entities/redemption": () => ({ body: { items: [pending] } }),
      "POST /commands/redemption.resend": () => ({ body: { redemption: pending } }),
    });
    await openPanel(server);
    await userEvent.click(await screen.findByRole("button", { name: "Send again" }));
    expect(await screen.findByText("The notification was sent again.")).toBeTruthy();
    expect(server.find("POST /commands/redemption.resend")[0]?.body).toEqual({ redemptionId: "rdm_1" });
    expect(screen.getByText("Waiting for the guest to confirm…")).toBeTruthy();
    // Still counting down to the original expiresAt (2:05 at the start), not a fresh 5 minutes.
    expect(screen.getByText(/^2:0\d left$/)).toBeTruthy();
  });

  it("cancels a pending Redemption", async () => {
    const pending = redemption();
    const server = panelServer(full(), {
      "GET /entities/redemption": () => ({ body: { items: [pending] } }),
      "POST /commands/redemption.cancel": () => ({ body: { redemption: { ...pending, status: "cancelled" } } }),
    });
    await openPanel(server);
    await userEvent.click(await screen.findByRole("button", { name: "Cancel" }));
    expect(await screen.findByText("The redemption was cancelled.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Redeem “Бесплатный кофе”" })).toBeTruthy();
  });

  it("shows the confirmation from the live event with the new balance", async () => {
    const pending = redemption();
    const confirmed = { ...pending, status: "confirmed", confirmedAt: new Date().toISOString() };
    const server = panelServer(full(), {
      "GET /entities/redemption": () => ({ body: { items: [pending] } }),
      "GET /registers/reg_1/events": () =>
        sseResponse([{ id: "7", type: "redemption.confirmed", data: { redemption: confirmed, customer: full({ balances: { prg_1: { stamps: 0 } } }), balance: 0 } }]),
    });
    await openPanel(server);
    expect(await screen.findByText("✅ Confirmed — hand over “Бесплатный кофе”.")).toBeTruthy();
    expect(screen.getByText("Бесплатный кофе: 6 more stamps needed")).toBeTruthy();
  });

  it.each([
    ["expired", "Time is up — the guest did not confirm."],
    ["cancelled", "The redemption was cancelled."],
  ])("shows a %s Redemption from the live event", async (status, text) => {
    const pending = redemption();
    const server = panelServer(full(), {
      "GET /entities/redemption": () => ({ body: { items: [pending] } }),
      "GET /registers/reg_1/events": () => sseResponse([{ id: "8", type: "redemption.expired", data: { redemption: { ...pending, status }, customer: full() } }]),
    });
    await openPanel(server);
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it("shows time is up when the countdown ends before the event", async () => {
    const pending = redemption({ expiresAt: new Date(Date.now() + 1200).toISOString() });
    await openPanel(panelServer(full(), { "GET /entities/redemption": () => ({ body: { items: [pending] } }) }));
    expect(await screen.findByText("Waiting for the guest to confirm…")).toBeTruthy();
    await act(() => new Promise((resolve) => setTimeout(resolve, 2100)));
    await waitFor(() => expect(screen.getByText("Time is up — the guest did not confirm.")).toBeTruthy());
  });
});

describe("countdown", () => {
  it("formats minutes and seconds and stops at zero", () => {
    const now = Date.parse("2026-12-08T12:00:00Z");
    expect(countdown("2026-12-08T12:04:05Z", now)).toBe("4:05");
    expect(countdown("2026-12-08T12:00:00.500Z", now)).toBe("0:01");
    expect(countdown("2026-12-08T11:59:00Z", now)).toBe("0:00");
  });
});
