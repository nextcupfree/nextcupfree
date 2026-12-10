import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cashierSession, customer, docsProgram, errorBody, fakeServer, feedScan, location, operation, register, renderApp, type Handler } from "../../test-utils.tsx";

function panelServer(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/register/reg_1": () => ({ body: register() }),
    "GET /entities/location/loc_1": () => ({ body: location() }),
    "GET /entities/program": () => ({ body: { items: [docsProgram()] } }),
    "GET /registers/reg_1/scans": () => ({ body: { items: [feedScan()] } }),
    ...extra,
  });
}

async function openPanel(server: ReturnType<typeof panelServer>) {
  renderApp({ route: "/registers/reg_1?customer=cus_1", session: cashierSession(), server });
  return screen.findByRole("region", { name: "Customer 🦊 47" });
}

const limit = (details: Record<string, unknown>): Handler => () => ({ status: 422, body: errorBody("LIMIT_EXCEEDED", details) });

describe("Customer panel: accrual", () => {
  it("offers +1 … +maxPerOperation", async () => {
    await openPanel(panelServer());
    expect(screen.getAllByRole("button", { name: /^Add \d$/ }).map((b) => b.textContent)).toEqual(["+1", "+2", "+3"]);
  });

  it("accrues at this Register and shows the new balance", async () => {
    const server = panelServer({ "POST /commands/accrual.create": () => ({ body: { operation: {}, balance: 5 } }) });
    await openPanel(server);
    await userEvent.click(screen.getByRole("button", { name: "Add 2" }));
    expect(await screen.findByText("2 stamps added")).toBeTruthy();
    expect(server.find("POST /commands/accrual.create")[0]?.body).toEqual({ customerId: "cus_1", programId: "prg_1", counter: "stamps", amount: 2, registerId: "reg_1" });
    await waitFor(() => expect(Array.from(document.querySelectorAll("progress")).every((p) => (p as HTMLProgressElement).value === 5)).toBe(true));
  });

  it.each([
    [{ limit: "maxPerOperation", allowed: 3 }, "At most 3 at a time."],
    [{ limit: "carryOver", allowed: 2 }, "The card is full: 2 more allowed."],
    [{ limit: "carryOver", allowed: 0 }, "The card is full — redeem the reward."],
    [{ limit: "cooldownMinutes", allowed: 0, retryAfterSeconds: 3601 }, "Next accrual in 61 min."],
    [{ limit: "maxPerDay", allowed: 1 }, "Daily limit: 1 more allowed."],
    [{ limit: "maxPerDay", allowed: 0, retryAfterSeconds: 100 }, "The daily limit is reached."],
  ])("explains LIMIT_EXCEEDED %o", async (details, text) => {
    await openPanel(panelServer({ "POST /commands/accrual.create": limit(details) }));
    await userEvent.click(screen.getByRole("button", { name: "Add 1" }));
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it("retries a failed accrual with the same Idempotency-Key", async () => {
    let attempts = 0;
    const server = panelServer({
      "POST /commands/accrual.create": () => (++attempts === 1 ? { status: 429, body: errorBody("RATE_LIMITED", { retryAfterSeconds: 1 }) } : { body: { operation: {}, balance: 4 } }),
    });
    await openPanel(server);
    await userEvent.click(screen.getByRole("button", { name: "Add 1" }));
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText("1 stamp added")).toBeTruthy();
    const [first, second] = server.find("POST /commands/accrual.create");
    expect(second?.headers.get("Idempotency-Key")).toBe(first?.headers.get("Idempotency-Key"));
  });

  it("uses a new key for the next accrual after a success", async () => {
    const server = panelServer({ "POST /commands/accrual.create": () => ({ body: { operation: {}, balance: 4 } }) });
    await openPanel(server);
    await userEvent.click(screen.getByRole("button", { name: "Add 1" }));
    await screen.findByText("1 stamp added");
    await userEvent.click(screen.getByRole("button", { name: "Add 1" }));
    await waitFor(() => expect(server.find("POST /commands/accrual.create")).toHaveLength(2));
    const [first, second] = server.find("POST /commands/accrual.create");
    expect(second?.headers.get("Idempotency-Key")).not.toBe(first?.headers.get("Idempotency-Key"));
  });

  it("shows other refusals without a retry", async () => {
    await openPanel(panelServer({ "POST /commands/accrual.create": () => ({ status: 403, body: errorBody("FORBIDDEN") }) }));
    await userEvent.click(screen.getByRole("button", { name: "Add 1" }));
    expect(await screen.findByText("You are not allowed to do this.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });
});

describe("Customer panel: tiers and bonuses", () => {
  const tiered = docsProgram({
    tiers: {
      basis: "visits",
      periodDays: 180,
      levels: [
        { id: "silver", threshold: 5, bonusPercent: 50, attrs: { public: { title: "Серебро" } } },
        { id: "gold", threshold: 15, bonusPercent: 100, attrs: { public: { title: "Золото" } } },
      ],
    },
  });
  const tieredGuest = customer({ tiers: { prg_1: { level: "silver", value: 7, next: { level: "gold", threshold: 15 } } } });
  const tieredServer = (extra: Record<string, Handler> = {}) =>
    panelServer({
      "GET /entities/program": () => ({ body: { items: [tiered] } }),
      "GET /registers/reg_1/scans": () => ({ body: { items: [feedScan({ customer: tieredGuest })] } }),
      ...extra,
    });
  const bonusesReply: Handler = () => ({
    body: {
      operation: operation({ id: "op_acc", amount: 2 }),
      balance: 8,
      bonuses: [
        operation({ id: "op_tier", kind: "tier", amount: 1 }),
        operation({ id: "op_friend", kind: "referral", amount: 2, staffId: undefined, registerId: undefined } as never),
        // The referrer's bonus of the same accrual: not this Customer's.
        operation({ id: "op_referrer", kind: "referral", amount: 3, customerId: "cus_referrer", staffId: undefined, registerId: undefined } as never),
      ],
    },
  });

  it.each([
    ["available", "🎂 Birthday: gift with this purchase"],
    ["given", "🎂 Birthday gift received"],
  ] as const)("flags the birthday (%s) without the date", async (status, text) => {
    const guest = customer({ birthdayBonus: { prg_1: status } });
    const panel = await openPanel(panelServer({ "GET /registers/reg_1/scans": () => ({ body: { items: [feedScan({ customer: guest })] } }) }));
    expect(within(panel).getByText(text)).toBeTruthy();
  });

  it("no birthday flag otherwise", async () => {
    const panel = await openPanel(panelServer());
    expect(within(panel).queryByText(/🎂/)).toBeNull();
  });

  it("names the happy hour and birthday bonuses", async () => {
    const reply: Handler = () => ({
      body: {
        operation: operation({ id: "op_acc", amount: 1 }),
        balance: 7,
        bonuses: [operation({ id: "op_hh", kind: "happyHour", amount: 1 }), operation({ id: "op_bd", kind: "birthday", amount: 3 })],
      },
    });
    await openPanel(panelServer({ "POST /commands/accrual.create": reply }));
    await userEvent.click(screen.getByRole("button", { name: "Add 1" }));
    expect(await screen.findByText("+1 happy hours")).toBeTruthy();
    expect(screen.getByText("+3 birthday gift")).toBeTruthy();
  });

  it("names the survey and partner bonuses", async () => {
    const reply: Handler = () => ({
      body: {
        operation: operation({ id: "op_acc", amount: 1 }),
        balance: 9,
        bonuses: [operation({ id: "op_sv", kind: "survey", amount: 2 }), operation({ id: "op_pt", kind: "partner", amount: 1 })],
      },
    });
    await openPanel(panelServer({ "POST /commands/accrual.create": reply }));
    await userEvent.click(screen.getByRole("button", { name: "Add 1" }));
    expect(await screen.findByText("+2 for a survey")).toBeTruthy();
    expect(screen.getByText("+1 from a partner")).toBeTruthy();
  });

  it("shows the Customer's tier", async () => {
    const panel = await openPanel(tieredServer());
    expect(within(panel).getByText("“Серебро” level: +50% on every accrual")).toBeTruthy();
    expect(within(panel).getByText("8 more visits to “Золото”")).toBeTruthy();
  });

  it("shows this Customer's tier and referral bonuses after an accrual", async () => {
    await openPanel(tieredServer({ "POST /commands/accrual.create": bonusesReply }));
    await userEvent.click(screen.getByRole("button", { name: "Add 2" }));
    expect(await screen.findByText("+1 tier bonus")).toBeTruthy();
    expect(screen.getByText("+2 for a friend")).toBeTruthy();
    expect(screen.queryByText("+3 for a friend")).toBeNull();
  });

  it("names the bonuses in Russian", async () => {
    renderApp({ route: "/registers/reg_1?customer=cus_1", session: cashierSession(), server: tieredServer({ "POST /commands/accrual.create": bonusesReply }), locale: "ru" });
    await userEvent.click(await screen.findByRole("button", { name: "Начислить 2" }));
    expect(await screen.findByText("+1 бонус уровня")).toBeTruthy();
    expect(screen.getByText("+2 за друга")).toBeTruthy();
  });

  it("shows no bonus line without bonuses", async () => {
    await openPanel(tieredServer({ "POST /commands/accrual.create": () => ({ body: { operation: operation(), balance: 4 } }) }));
    await userEvent.click(screen.getByRole("button", { name: "Add 1" }));
    await screen.findByText("1 stamp added");
    expect(screen.queryByText(/tier bonus|for a friend/)).toBeNull();
  });
});
