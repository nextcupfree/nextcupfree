import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cashierSession, customer, customerEntity, docsProgram, errorBody, fakeServer, feedScan, location, operation, pointsProgram, register, renderApp, type Handler } from "../../test-utils.tsx";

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

/** The feed has no attrs: the name comes with the entity. */
const entityServer = (overrides: Parameters<typeof customerEntity>[0], extra: Record<string, Handler> = {}) =>
  panelServer({ "GET /entities/customer/cus_1": () => ({ body: customerEntity(overrides) }), ...extra });
const nameLine = () => document.querySelector(".ncf-customer-panel__name");

describe("Customer panel: the guest's name", () => {
  it("appears next to the marker and stays after an accrual", async () => {
    const server = entityServer({ attrs: { client: { name: " <b>Аня</b> " } } }, { "POST /commands/accrual.create": () => ({ body: { operation: {}, balance: 5 } }) });
    const panel = await openPanel(server);
    expect(await within(panel).findByText("<b>Аня</b>")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Add 2" }));
    await screen.findByText("2 stamps added");
    expect(nameLine()?.textContent).toBe("<b>Аня</b>");
  });

  it("is cut to 40 characters", async () => {
    const panel = await openPanel(entityServer({ attrs: { client: { name: "я".repeat(60) } } }));
    expect(await within(panel).findByText("я".repeat(40))).toBeTruthy();
  });

  it.each([[undefined], [null], [7], [{ a: 1 }], ["  "]])("no line for %j", async (name) => {
    const server = entityServer({ attrs: { client: { name } }, birthdayBonus: { prg_1: "available" } });
    const panel = await openPanel(server);
    // The flag comes with the same answer.
    await within(panel).findByText(/🎂/);
    expect(nameLine()).toBeNull();
  });

  it("the panel works when the load fails", async () => {
    const panel = await openPanel(panelServer({ "GET /entities/customer/cus_1": () => ({ status: 500, body: errorBody("INTERNAL") }) }));
    expect(within(panel).getByRole("button", { name: "Add 1" })).toBeTruthy();
    expect(nameLine()).toBeNull();
  });

  it("is loaded again on a new scan of the open Customer, so a deleted name goes away", async () => {
    let name: string | undefined = "Аня";
    let send: (text: string) => void = () => undefined;
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (send = (text) => c.enqueue(new TextEncoder().encode(text))) });
    const server = panelServer({
      "GET /entities/customer/cus_1": () => ({ body: customerEntity(name ? { attrs: { client: { name } } } : {}) }),
      "GET /registers/reg_1/events": () => new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } }),
    });
    const panel = await openPanel(server);
    await within(panel).findByText("Аня");
    name = undefined;
    const scan = feedScan({ scannedAt: new Date(Date.now() + 1000).toISOString() });
    act(() => send(`id: e1\nevent: scan.created\ndata: ${JSON.stringify(scan)}\n\n`));
    await waitFor(() => expect(nameLine()).toBeNull());
  });
});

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

  it.each([
    ["available", "🎂 Birthday: 10% discount, apply it at the register", true],
    ["given", "🎂 Birthday gift received", false],
  ] as const)("shows a discount gift (%s) with the Owner's text", async (status, text, withText) => {
    const program = docsProgram({ birthday: { windowDays: 7, discountPercent: 10, text: "Whole <b>menu</b>" } });
    const guest = customer({ birthdayBonus: { prg_1: status } });
    const panel = await openPanel(
      panelServer({ "GET /entities/program": () => ({ body: { items: [program] } }), "GET /registers/reg_1/scans": () => ({ body: { items: [feedScan({ customer: guest })] } }) }),
    );
    expect(within(panel).getByText(text)).toBeTruthy();
    expect(within(panel).queryByText("Whole <b>menu</b>") !== null).toBe(withText);
  });

  it.each([
    ["a discount in a receipt-based Program", { discountPercent: 10 }, true, "available", true],
    ["a discount in a Program without a bill", { discountPercent: 10 }, false, "available", false],
    ["an accrual gift", { percent: 50 }, true, "available", false],
    ["a gift given before the switch", { discountPercent: 10 }, true, "given", false],
  ] as const)("asks for the bill after the discount only when it matters: %s", async (_name, gift, byReceipt, status, asks) => {
    const program = (byReceipt ? pointsProgram : docsProgram)({ id: "prg_1", birthday: { windowDays: 7, ...gift } });
    const guest = customer({ birthdayBonus: { prg_1: status } });
    const panel = await openPanel(
      panelServer({ "GET /entities/program": () => ({ body: { items: [program] } }), "GET /registers/reg_1/scans": () => ({ body: { items: [feedScan({ customer: guest })] } }) }),
    );
    expect(within(panel).queryByText("Enter the bill after the discount.") !== null).toBe(asks);
  });

  it("shows a text gift", async () => {
    const program = docsProgram({ birthday: { windowDays: 7, text: "Dessert" } });
    const panel = await openPanel(
      panelServer({
        "GET /entities/program": () => ({ body: { items: [program] } }),
        "GET /registers/reg_1/scans": () => ({ body: { items: [feedScan({ customer: customer({ birthdayBonus: { prg_1: "available" } }) })] } }),
      }),
    );
    expect(within(panel).getByText("🎂 Birthday: give the gift")).toBeTruthy();
    expect(within(panel).getByText("Dessert")).toBeTruthy();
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

describe("Customer panel: a Personal offer", () => {
  const offer = (id: string, amount: number, expiresAt: Date) => ({ id, programId: "prg_1", counter: "stamps", amount, expiresAt: expiresAt.toISOString() });
  const panelWith = (offers: ReturnType<typeof offer>[], stamps = 1) =>
    openPanel(panelServer({ "GET /registers/reg_1/scans": () => ({ body: { items: [feedScan({ customer: customer({ offers, balances: { prg_1: { stamps } } }) })] } }) }));

  it("shows the one the next accrual uses, with its last day", async () => {
    const panel = await panelWith([offer("ofr_1", 2, new Date(2099, 0, 6)), offer("ofr_2", 1, new Date(2099, 0, 9))]);
    expect(await within(panel).findByText("🎁 +2 stamps with this accrual, until January 5")).toBeTruthy();
    expect(within(panel).getAllByText(/🎁/)).toHaveLength(1);
  });

  // The card holds 6 without carry-over and an accrual adds up to 3.
  it.each([
    [2, 3, "🎁 Up to +3 stamps with this accrual, until January 5"],
    [3, 3, "🎁 Up to +2 stamps with this accrual, until January 5"],
    [5, 2, "🎁 No room on the card for the bonus: it waits until January 5"],
    [6, 2, "🎁 No room on the card for the bonus: it waits until January 5"],
  ])("with %i stamps promises only what fits of +%i", async (stamps, amount, text) => {
    const panel = await panelWith([offer("ofr_1", amount, new Date(2099, 0, 6))], stamps);
    expect(await within(panel).findByText(text)).toBeTruthy();
  });

  it("does not show an expired one", async () => {
    const panel = await panelWith([offer("ofr_1", 2, new Date(Date.now() - 1000))]);
    expect(within(panel).queryByText(/🎁/)).toBeNull();
  });

  it("names the bonus after the accrual", async () => {
    const bonus = operation({ id: "opr_2", kind: "offer", amount: 2, customerId: "cus_1" });
    const panel = await openPanel(panelServer({ "POST /commands/accrual.create": () => ({ body: { operation: operation(), balance: 6, bonuses: [bonus] } }) }));
    await userEvent.click(within(panel).getByRole("button", { name: "Add 1" }));
    expect(await screen.findByText("+2 personal bonus")).toBeTruthy();
  });
});
