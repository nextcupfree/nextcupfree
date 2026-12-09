import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cashierSession, customer, errorBody, fakeServer, feedScan, location, pointsProgram, redemption, register, renderApp, type Handler } from "../../test-utils.tsx";

const guest = (points = 500, pushReady = true) => customer({ balances: { prg_1: { points } }, pushReady });
function discount(overrides = {}) {
  const { rewardId: _reward, ...rest } = redemption({ kind: "discount", counter: "points", cost: 240, receiptAmount: 80000, ...overrides });
  return rest;
}

function panelServer(c = guest(), extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/register/reg_1": () => ({ body: register() }),
    "GET /entities/location/loc_1": () => ({ body: location() }),
    "GET /entities/program": () => ({ body: { items: [pointsProgram()] } }),
    "GET /registers/reg_1/scans": () => ({ body: { items: [feedScan({ customer: c })] } }),
    ...extra,
  });
}

async function openPanel(server: ReturnType<typeof panelServer>) {
  renderApp({ route: "/registers/reg_1?customer=cus_1", session: cashierSession(), server });
  return screen.findByRole("region", { name: "Customer 🦊 47" });
}

const discountBill = () => screen.getByLabelText("Bill to pay, ₽");

describe("Customer panel: points discount", () => {
  it("offers the reward of the showcase with units of points", async () => {
    await openPanel(panelServer(guest(100)));
    expect(screen.getByText("Капучино: 50 points to go")).toBeTruthy();
  });

  it("suggests the largest discount and requests it", async () => {
    const server = panelServer(guest(), { "POST /commands/redemption.request": () => ({ body: { redemption: discount() } }) });
    await openPanel(server);
    await userEvent.type(discountBill(), "800");
    expect(screen.getByText("Up to 240 ₽ with points")).toBeTruthy();
    expect((screen.getByLabelText("Discount, ₽") as HTMLInputElement).value).toBe("240");
    await userEvent.click(screen.getByRole("button", { name: "Pay with points" }));
    expect(await screen.findByText("Waiting for the guest to confirm…")).toBeTruthy();
    expect(screen.getByText("The guest got a notification: 240 ₽ off a 800 ₽ bill with points. The points are written off when they tap it.")).toBeTruthy();
    expect(server.find("POST /commands/redemption.request")[0]?.body).toEqual({
      customerId: "cus_1",
      programId: "prg_1",
      counter: "points",
      amount: 240,
      receiptAmount: 80000,
      registerId: "reg_1",
    });
  });

  it("caps the discount at the balance and refuses more", async () => {
    const server = panelServer(guest(100));
    await openPanel(server);
    await userEvent.type(discountBill(), "800");
    expect(screen.getByText("Up to 100 ₽ with points")).toBeTruthy();
    const amount = screen.getByLabelText("Discount, ₽");
    await userEvent.clear(amount);
    await userEvent.type(amount, "150");
    expect(screen.getByText("A whole number from 1 to 100")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Pay with points" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("needs push like a reward", async () => {
    await openPanel(panelServer(guest(500, false)));
    await userEvent.type(discountBill(), "800");
    expect((screen.getByRole("button", { name: "Pay with points" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it.each([
    [errorBody("VALIDATION_FAILED", { field: "amount", reason: "overMaxPercent", allowed: 200 }), "At most 200 ₽ of this bill can be paid with points."],
    [errorBody("INSUFFICIENT_BALANCE", { balance: 100, cost: 240 }), "Not enough on the balance."],
  ])("explains a refused discount %#", async (body, text) => {
    await openPanel(panelServer(guest(), { "POST /commands/redemption.request": () => ({ status: 422, body }) }));
    await userEvent.type(discountBill(), "800");
    await userEvent.click(screen.getByRole("button", { name: "Pay with points" }));
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it("after a confirmed discount offers points for the paid part", async () => {
    const server = panelServer(guest(260), {
      "GET /entities/redemption": () => ({ body: { items: [discount({ status: "confirmed", confirmedAt: new Date().toISOString() })] } }),
    });
    await openPanel(server);
    expect(await screen.findByText("✅ Confirmed — 240 ₽ off with points.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Add points for the paid 560 ₽" }));
    expect((screen.getByLabelText("Bill, ₽") as HTMLInputElement).value).toBe("560");
    expect(screen.getByText("+28 points")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add points for the paid 560 ₽" })).toBeNull();
  });
});
