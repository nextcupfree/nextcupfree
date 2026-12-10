import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Business, Session } from "../../shared/types.ts";
import { business, cashierSession, docsProgram, errorBody, fakeServer, location, ownerSession, partner, register, renderApp, type Handler } from "../../test-utils.tsx";

const day = 24 * 60 * 60 * 1000;
const paidFeatures = ["broadcasts", "broadcasts.segments", "broadcasts.scheduled", "reminders", "reports.builder", "export", "branding"];
const trialPlan: Business["plan"] = { id: "trial", features: paidFeatures, quotas: { "broadcasts.perCustomerPerWeek": 2 } };

const image = (id: string) => ({ id, contentType: "image/png", bytes: 2048, width: 192, height: 192, url: `/api/v1/images/${id}`, createdAt: "2026-12-09T10:00:00Z" });

function sessionWith(patch: Partial<Business>): Session {
  return { ...ownerSession(), business: { ...business, ...patch } };
}

function server(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/location": () => ({ body: { items: [location()] } }),
    "GET /entities/register": () => ({ body: { items: [register(), register({ id: "reg_2", name: "Касса 2" })] } }),
    "GET /entities/program": () => ({ body: { items: [docsProgram(), docsProgram({ id: "prg_2", active: false })] } }),
    "GET /entities/image": () => ({ body: { items: [image("img_1"), image("img_2")] } }),
    "GET /entities/partner": () => ({ body: { items: [partner()] } }),
    ...extra,
  });
}

async function open(session: Session, s = server()) {
  const view = renderApp({ route: "/plan", session, server: s });
  await screen.findByRole("heading", { name: "Plan" });
  return view;
}

async function start() {
  await userEvent.click(await screen.findByRole("button", { name: "Start the 14-day Trial" }));
  const dialog = await screen.findByRole("dialog");
  await userEvent.click(within(dialog).getByRole("button", { name: "Start" }));
}

describe("PlanPage", () => {
  it("shows the free plan: locked features and quota usage", async () => {
    await open(sessionWith({ plan: { ...business.plan, quotas: { ...business.plan.quotas, "images.max": 20, "partners.max": 2 } } }));
    expect(screen.getByText("Free plan")).toBeTruthy();
    expect(screen.getByText("🔒 Broadcasts")).toBeTruthy();
    expect(screen.getByText("🔒 Reminders")).toBeTruthy();
    expect(screen.getByText("🔒 Export")).toBeTruthy();
    expect(await screen.findByText("Locations: 1 of 1")).toBeTruthy();
    expect(screen.getByText("Registers: 2 of 2")).toBeTruthy();
    expect(screen.getByText("Programs: 1 of 1")).toBeTruthy();
    expect(screen.getByText("Images: 2 of 20")).toBeTruthy();
    expect(screen.getByText("Partners: 1 of 2")).toBeTruthy();
  });

  it("starts the Trial after a confirmation and reloads the session", async () => {
    const started = sessionWith({ plan: trialPlan, trial: { status: "active", endsAt: new Date(Date.now() + 14 * day).toISOString() } });
    const s = server({ "POST /commands/trial.start": () => ({ body: started.business }), "GET /auth/session": () => ({ body: started }) });
    await open(ownerSession(), s);
    await start();
    expect(await screen.findByText(/Trial until .*: 14 days left/)).toBeTruthy();
    const call = s.find("POST /commands/trial.start")[0];
    expect(call?.headers.get("Idempotency-Key")).toBeTruthy();
    await waitFor(() => expect(s.find("GET /auth/session").length).toBeGreaterThan(0));
    expect(screen.getByText("✓ Broadcasts")).toBeTruthy();
    expect(screen.getByText("Locations: 1 (no limit)")).toBeTruthy();
    expect(screen.getByText("Images: 2 (no limit)")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start the 14-day Trial" })).toBeNull();
  });

  it("does nothing when the confirmation is cancelled", async () => {
    const s = server();
    await open(ownerSession(), s);
    await userEvent.click(await screen.findByRole("button", { name: "Start the 14-day Trial" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(s.find("POST /commands/trial.start")).toHaveLength(0);
  });

  it("repeats a failed start with the same key", async () => {
    let attempt = 0;
    const started = sessionWith({ plan: trialPlan, trial: { status: "active", endsAt: new Date(Date.now() + 14 * day).toISOString() } });
    const s = server({
      "POST /commands/trial.start": () => (++attempt === 1 ? { status: 500, body: errorBody("INTERNAL") } : { body: started.business }),
      "GET /auth/session": () => ({ body: started }),
    });
    await open(ownerSession(), s);
    await start();
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText(/Trial until .*: 14 days left/)).toBeTruthy();
    const [first, second] = s.find("POST /commands/trial.start");
    expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
  });

  it.each([
    ["used", "The Trial has already been used for this business."],
    ["paidPlan", "The Trial is only for the free plan."],
  ])("explains a refused start (%s)", async (reason, text) => {
    const s = server({ "POST /commands/trial.start": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "trial", reason }) }) });
    await open(ownerSession(), s);
    await start();
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it("shows an active Trial with its end", async () => {
    await open(sessionWith({ plan: trialPlan, trial: { status: "active", endsAt: new Date(Date.now() + 3 * day - 60_000).toISOString() } }));
    expect(screen.getByText("Trial")).toBeTruthy();
    expect(screen.getByText(/Trial until .*: 3 days left/)).toBeTruthy();
    expect(screen.getByText("✓ Reminders")).toBeTruthy();
  });

  it("shows an ended Trial without the button", async () => {
    await open(sessionWith({ trial: { status: "ended", endsAt: "2026-11-20T09:00:00Z" } }));
    expect(screen.getByText(/The Trial ended/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start the 14-day Trial" })).toBeNull();
  });

  it("shows a paid plan", async () => {
    await open(sessionWith({ plan: { id: "paid", features: paidFeatures, quotas: {} }, trial: { status: "unavailable" } }));
    expect(screen.getByText("Paid plan")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Start the 14-day Trial" })).toBeNull();
  });

  it("shows the end of an active Paid period in the header", async () => {
    await open(sessionWith({ plan: { id: "paid", features: paidFeatures, quotas: {} }, trial: { status: "unavailable" }, paidPeriod: { status: "active", endsAt: new Date(Date.now() + 10 * day).toISOString() } }));
    expect(screen.getByText(/^Paid plan until /)).toBeTruthy();
    expect(screen.getByText("✓ Branding")).toBeTruthy();
  });

  it("shows an ended Paid period on the free plan", async () => {
    await open(sessionWith({ trial: { status: "unavailable" }, paidPeriod: { status: "ended", endsAt: "2026-11-20T09:00:00Z" } }));
    expect(screen.getByText("Free plan")).toBeTruthy();
    expect(screen.getByText(/The paid period ended on/)).toBeTruthy();
    expect(screen.queryByText("You are on the paid plan.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Start the 14-day Trial" })).toBeNull();
  });

  it("is for the Owner only", async () => {
    const { router } = renderApp({ route: "/plan", session: cashierSession(), server: server() });
    await waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
  });
});
