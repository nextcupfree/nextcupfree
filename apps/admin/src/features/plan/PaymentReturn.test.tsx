import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Business, PlanPayment, Session } from "../../shared/types.ts";
import { business, errorBody, fakeServer, ownerSession, renderApp, renderWithProviders } from "../../test-utils.tsx";
import { PaymentReturn } from "./PaymentReturn.tsx";

const day = 24 * 60 * 60 * 1000;
const paidUntil = new Date(Date.now() + 30 * day).toISOString();
const paidFeatures = ["broadcasts", "broadcasts.segments", "broadcasts.scheduled", "reminders", "reports.builder", "export", "branding"];

const pending: PlanPayment = {
  id: "pay_1", offerId: "month", days: 30, price: { amount: 99000, currency: "RUB" }, status: "pending",
  confirmationUrl: "https://pay.example/checkout/1", staffId: "stf_owner", createdAt: "2026-12-09T10:00:00Z",
};
const { confirmationUrl: _url, ...base } = pending;
const succeeded: PlanPayment = { ...base, status: "succeeded", paidFrom: new Date().toISOString(), paidUntil, settledAt: new Date().toISOString() };
const canceled: PlanPayment = { ...base, status: "canceled", settledAt: new Date().toISOString() };

const paidBusiness: Business = { ...business, plan: { id: "paid", features: paidFeatures, quotas: {} }, trial: { status: "unavailable" }, paidPeriod: { status: "active", endsAt: paidUntil } };

describe("PaymentReturn", () => {
  it("shows a succeeded payment, refreshes the session and drops the query", async () => {
    const paid: Session = { ...ownerSession(), business: paidBusiness };
    let sessions = 0;
    const s = fakeServer({
      "GET /entities/plan-payment/pay_1": () => ({ body: succeeded }),
      "GET /auth/session": () => ({ body: ++sessions === 1 ? ownerSession() : paid }),
    });
    const { router } = renderApp({ route: "/plan?payment=pay_1", server: s });
    expect(await screen.findByText(/Payment received\. Paid plan until/)).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText(/Paid plan until/).length).toBeGreaterThan(1));
    await waitFor(() => expect(router.state.location.search).toBe(""));
    expect(screen.getByText(/Payment received/)).toBeTruthy();
  });

  it("polls a pending payment until it settles", async () => {
    let calls = 0;
    const s = fakeServer({ "GET /entities/plan-payment/pay_1": () => ({ body: ++calls < 3 ? pending : canceled }) });
    renderWithProviders(<PaymentReturn id="pay_1" intervalMs={10} timeoutMs={5_000} onDone={() => {}} />, { server: s, session: ownerSession() });
    expect(await screen.findByText("Checking the payment…")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Back to payment" }).getAttribute("href")).toBe("https://pay.example/checkout/1");
    expect(await screen.findByText("The payment did not go through; no money was taken.")).toBeTruthy();
    expect(calls).toBe(3);
  });

  it("gives up after the timeout", async () => {
    const s = fakeServer({ "GET /entities/plan-payment/pay_1": () => ({ body: pending }) });
    renderWithProviders(<PaymentReturn id="pay_1" intervalMs={10} timeoutMs={50} onDone={() => {}} />, { server: s, session: ownerSession() });
    expect(await screen.findByText("The payment is not confirmed yet. Reload the page later.")).toBeTruthy();
    const asked = s.find("GET /entities/plan-payment/pay_1").length;
    await new Promise((r) => setTimeout(r, 60));
    expect(s.find("GET /entities/plan-payment/pay_1").length).toBe(asked);
  });

  it("checks again after a failed check", async () => {
    let calls = 0;
    const s = fakeServer({ "GET /entities/plan-payment/pay_1": () => (++calls === 1 ? { status: 500, body: errorBody("INTERNAL") } : { body: canceled }) });
    renderWithProviders(<PaymentReturn id="pay_1" intervalMs={10} timeoutMs={50} onDone={() => {}} />, { server: s, session: ownerSession() });
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText("The payment did not go through; no money was taken.")).toBeTruthy();
  });
});
