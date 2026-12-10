import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cashierSession, customer, errorBody, fakeServer, feedScan, location, operation, pointsProgram, register, renderApp, type Handler } from "../../test-utils.tsx";

const guest = customer({ balances: { prg_1: { points: 40 } }, balanceExpiresAt: { prg_1: { points: "2027-01-07T10:00:00Z" } } });

function panelServer(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/register/reg_1": () => ({ body: register() }),
    "GET /entities/location/loc_1": () => ({ body: location() }),
    "GET /entities/program": () => ({ body: { items: [pointsProgram()] } }),
    "GET /registers/reg_1/scans": () => ({ body: { items: [feedScan({ customer: guest })] } }),
    ...extra,
  });
}

async function openPanel(server: ReturnType<typeof panelServer>) {
  renderApp({ route: "/registers/reg_1?customer=cus_1", session: cashierSession(), server });
  return screen.findByRole("region", { name: "Customer 🦊 47" });
}

describe("Customer panel: accrual from a bill", () => {
  it("shows the balance and when it expires instead of the +N buttons", async () => {
    const panel = await openPanel(panelServer());
    expect(within(panel).getByText("40 points")).toBeTruthy();
    expect(within(panel).getByText("Expire on January 7")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Add \d$/ })).toBeNull();
  });

  it("previews the points and accrues the bill in kopecks with an idempotency key", async () => {
    const server = panelServer({ "POST /commands/accrual.create": () => ({ body: { operation: {}, balance: 64 } }) });
    const panel = await openPanel(server);
    await userEvent.type(screen.getByLabelText("Bill, ₽"), "499,90");
    expect(screen.getByText("+24 points")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Add points" }));
    expect(await screen.findByText("24 points added")).toBeTruthy();
    const call = server.find("POST /commands/accrual.create")[0];
    expect(call?.body).toEqual({ customerId: "cus_1", programId: "prg_1", counter: "points", receiptAmount: 49990, registerId: "reg_1" });
    expect(call?.headers.get("Idempotency-Key")).toBeTruthy();
    await waitFor(() => expect(within(panel).getByText("64 points")).toBeTruthy());
    expect((screen.getByLabelText("Bill, ₽") as HTMLInputElement).value).toBe("");
  });

  it("shows the tier bonus of a bill accrual", async () => {
    const server = panelServer({
      "POST /commands/accrual.create": () => ({
        body: { operation: operation({ counter: "points", amount: 24 }), balance: 76, bonuses: [operation({ id: "op_tier", kind: "tier", counter: "points", amount: 12 })] },
      }),
    });
    await openPanel(server);
    await userEvent.type(screen.getByLabelText("Bill, ₽"), "499,90");
    await userEvent.click(screen.getByRole("button", { name: "Add points" }));
    expect(await screen.findByText("24 points added")).toBeTruthy();
    expect(screen.getByText("+12 tier bonus")).toBeTruthy();
  });

  it("does not send a bill too small for a point or not a sum", async () => {
    const server = panelServer();
    await openPanel(server);
    const bill = screen.getByLabelText("Bill, ₽");
    await userEvent.type(bill, "9,99");
    expect(screen.getByText("The bill is too small for a point.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Add points" }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.clear(bill);
    await userEvent.type(bill, "12,345");
    expect(screen.getByText("Enter the sum in rubles, for example 499,90.")).toBeTruthy();
    expect(server.find("POST /commands/accrual.create")).toHaveLength(0);
  });

  it.each([
    [errorBody("VALIDATION_FAILED", { field: "receiptAmount", reason: "tooSmall" }), "The bill is too small for a point."],
    [errorBody("LIMIT_EXCEEDED", { limit: "maxPerOperation", allowed: 10 }), "At most 10 at a time."],
    [errorBody("LIMIT_EXCEEDED", { limit: "maxPerDay", allowed: 0 }), "The daily limit is reached."],
  ])("explains a refused accrual %#", async (body, text) => {
    await openPanel(panelServer({ "POST /commands/accrual.create": () => ({ status: 422, body }) }));
    await userEvent.type(screen.getByLabelText("Bill, ₽"), "500");
    await userEvent.click(screen.getByRole("button", { name: "Add points" }));
    expect(await screen.findByText(text)).toBeTruthy();
  });
});
