import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leaveTo } from "../../shared/leave.ts";
import type { Business, PlanOffer, PlanPayment, Session } from "../../shared/types.ts";
import { business, errorBody, fakeServer, meta, ownerSession, renderApp, type Handler } from "../../test-utils.tsx";

vi.mock("../../shared/leave.ts", () => ({ leaveTo: vi.fn() }));

const day = 24 * 60 * 60 * 1000;
const offers: PlanOffer[] = [
  { id: "month", days: 30, price: { amount: 99000, currency: "RUB" } },
  { id: "year", days: 365, price: { amount: 990000, currency: "RUB" } },
  { id: "week", days: 7, price: { amount: 25000, currency: "RUB" } },
];
const paidFeatures = ["broadcasts", "broadcasts.segments", "broadcasts.scheduled", "reminders", "reports.builder", "export", "branding"];

const pending: PlanPayment = {
  id: "pay_1", offerId: "month", days: 30, price: { amount: 99000, currency: "RUB" }, status: "pending",
  confirmationUrl: "https://pay.example/checkout/1", staffId: "stf_owner", createdAt: "2026-12-09T10:00:00Z",
};

function sessionWith(patch: Partial<Business>): Session {
  return { ...ownerSession(), business: { ...business, ...patch } };
}

function server(handlers: Record<string, Handler> = {}, planOffers: PlanOffer[] | null = offers) {
  return fakeServer({ "GET /meta": () => ({ body: planOffers ? { ...meta, planOffers } : meta }), ...handlers });
}

/** Exact accessible name with any kind of space: prices use no-break spaces. */
function label(text: string): RegExp {
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s")}$`);
}

async function open(session: Session, s = server()) {
  renderApp({ route: "/plan", session, server: s });
  await screen.findByRole("heading", { name: "Plan" });
  return s;
}

async function pay(name: RegExp) {
  await userEvent.click(await screen.findByRole("button", { name }));
  const dialog = await screen.findByRole("dialog");
  await userEvent.click(within(dialog).getByRole("button", { name: "Go to payment" }));
}

describe("PaymentSection", () => {
  afterEach(() => vi.mocked(leaveTo).mockClear());

  it("tells that the operator sets up the paid plan when there are no offers", async () => {
    await open(ownerSession(), server({}, null));
    expect(await screen.findByText("The paid plan is set up by the service operator.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Pay for/ })).toBeNull();
  });

  it("offers every Plan offer with its period and price", async () => {
    await open(ownerSession());
    expect(await screen.findByRole("button", { name: label("Pay for a month — 990 ₽") })).toBeTruthy();
    expect(screen.getByRole("button", { name: label("Pay for a year — 9,900 ₽") })).toBeTruthy();
    expect(screen.getByRole("button", { name: label("Pay for 7 days — 250 ₽") })).toBeTruthy();
  });

  it("offers to extend an active Paid period", async () => {
    await open(sessionWith({ plan: { id: "paid", features: paidFeatures, quotas: {} }, trial: { status: "unavailable" }, paidPeriod: { status: "active", endsAt: new Date(Date.now() + 10 * day).toISOString() } }));
    expect(await screen.findByRole("button", { name: label("Extend by a month — 990 ₽") })).toBeTruthy();
  });

  it("starts a payment after a confirmation and goes to the payment page", async () => {
    const s = await open(ownerSession(), server({ "POST /commands/planPayment.create": () => ({ body: pending }) }));
    await userEvent.click(await screen.findByRole("button", { name: label("Pay for a month — 990 ₽") }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/starts at once/)).toBeTruthy();
    expect(within(dialog).getByText(/no automatic renewal/i)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole("button", { name: "Go to payment" }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith("https://pay.example/checkout/1"));
    const [call] = s.find("POST /commands/planPayment.create");
    expect(call?.body).toEqual({ offerId: "month" });
    expect(call?.headers.get("Idempotency-Key")).toBeTruthy();
  });

  it("does nothing when the confirmation is cancelled", async () => {
    const s = await open(ownerSession());
    await userEvent.click(await screen.findByRole("button", { name: label("Pay for a month — 990 ₽") }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(s.find("POST /commands/planPayment.create")).toHaveLength(0);
  });

  it("repeats a failed payment with the same key", async () => {
    let attempt = 0;
    const s = await open(ownerSession(), server({
      "POST /commands/planPayment.create": () => (++attempt === 1 ? { status: 500, body: errorBody("INTERNAL") } : { body: pending }),
    }));
    await pay(label("Pay for a month — 990 ₽"));
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledTimes(1));
    const [first, second] = s.find("POST /commands/planPayment.create");
    expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
  });

  it.each([
    ["plan", "operatorPlan", "Your plan is set by the service operator; it cannot be paid online."],
    ["plan", "tooFarAhead", "The plan is already paid more than a year ahead."],
    ["offerId", "unknown", "The offers have changed. Reload the page and choose again."],
  ])("explains a refused payment (%s %s)", async (field, reason, text) => {
    await open(ownerSession(), server({
      "POST /commands/planPayment.create": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field, reason, limit: 365 }) }),
    }));
    await pay(label("Pay for a month — 990 ₽"));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(leaveTo).not.toHaveBeenCalled();
  });

  it("has no buttons on an operator plan", async () => {
    await open(sessionWith({ plan: { id: "partner", features: paidFeatures, quotas: {} }, trial: { status: "unavailable" } }));
    expect(await screen.findByText("Your plan is set by the service operator.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Pay for/ })).toBeNull();
  });

  it("treats a paid plan without a Paid period as the operator's", async () => {
    await open(sessionWith({ plan: { id: "paid", features: paidFeatures, quotas: {} }, trial: { status: "unavailable" } }));
    expect(await screen.findByText("Your plan is set by the service operator.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^(Pay for|Extend by)/ })).toBeNull();
  });

  it("lists the latest payments", async () => {
    const items: PlanPayment[] = Array.from({ length: 22 }, (_, i) => ({
      ...pending, id: `pay_${i}`, status: i === 21 ? "succeeded" : "canceled", createdAt: new Date(Date.parse("2026-11-01T10:00:00Z") + i * day).toISOString(),
    }));
    await open(ownerSession(), server({ "GET /entities/plan-payment": () => ({ body: { items } }) }));
    const history = await screen.findByRole("region", { name: "Payments" });
    const rows = within(history).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(20);
    expect(within(rows[0]!).getByText("Paid")).toBeTruthy();
    expect(within(rows[0]!).getByText("990 ₽")).toBeTruthy();
    expect(within(rows[0]!).getByText("a month")).toBeTruthy();
    expect(within(rows[1]!).getByText("Not paid")).toBeTruthy();
  });

  it("hides an empty history", async () => {
    await open(ownerSession());
    await screen.findByRole("button", { name: label("Pay for a month — 990 ₽") });
    expect(screen.queryByRole("region", { name: "Payments" })).toBeNull();
  });
});
