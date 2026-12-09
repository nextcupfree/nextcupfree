import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { business, cashierSession, fakeServer, ownerSession, renderApp, renderWithProviders } from "../test-utils.tsx";
import { PaidPeriodBanner } from "./PaidPeriodBanner.tsx";

const day = 24 * 60 * 60 * 1000;
const paidPlan = { id: "paid", features: ["broadcasts"], quotas: {} };

describe("PaidPeriodBanner", () => {
  it("warns a week before the Paid period ends", () => {
    renderWithProviders(<PaidPeriodBanner paidPeriod={{ status: "active", endsAt: new Date(Date.now() + 3 * day - 60_000).toISOString() }} />);
    expect(screen.getByText(/The paid plan ends in 3 days\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: "About the plan" }).getAttribute("href")).toBe("/plan");
  });

  it("stays quiet earlier and without a Paid period", () => {
    const view = renderWithProviders(<PaidPeriodBanner paidPeriod={{ status: "active", endsAt: new Date(Date.now() + 8 * day).toISOString() }} />);
    expect(screen.queryByText(/The paid plan ends/)).toBeNull();
    view.unmount();
    renderWithProviders(<PaidPeriodBanner paidPeriod={{ status: "ended", endsAt: new Date(Date.now() - day).toISOString() }} />);
    expect(screen.queryByText(/The paid plan ends/)).toBeNull();
  });

  it("is shown to the Owner only", async () => {
    const paidPeriod = { status: "active" as const, endsAt: new Date(Date.now() + day).toISOString() };
    const owner = { ...ownerSession(), business: { ...business, plan: paidPlan, trial: { status: "unavailable" as const }, paidPeriod } };
    const view = renderApp({ route: "/account", session: owner, server: fakeServer() });
    expect(await screen.findByText(/The paid plan ends in 1 day\./)).toBeTruthy();
    view.unmount();
    const cashier = { ...cashierSession(), business: owner.business };
    renderApp({ route: "/account", session: cashier, server: fakeServer() });
    await screen.findByRole("navigation");
    expect(screen.queryByText(/The paid plan ends/)).toBeNull();
  });
});
