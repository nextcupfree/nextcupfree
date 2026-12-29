import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cashierSession, docsProgram, errorBody, fakeServer, ownerSession, renderApp, type Handler, type Reply } from "../../test-utils.tsx";

const print = vi.fn();
beforeEach(() => {
  print.mockClear();
  // happy-dom has no window.print.
  vi.stubGlobal("print", print);
});
afterEach(() => vi.unstubAllGlobals());

const batch = (extra: Record<string, unknown> = {}) => ({
  id: "cbt_1",
  programId: "prg_1",
  counter: "stamps",
  status: "active",
  issued: 24,
  used: 3,
  expiresAt: "2027-03-29T10:00:00Z",
  createdAt: "2026-12-29T10:00:00Z",
  ...extra,
});
const create = "POST /commands/codeBatch.create";
const cancel = "POST /commands/codeBatch.cancel";

function server(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/program": () => ({ body: { items: [docsProgram(), docsProgram({ id: "prg_off", active: false })] } }),
    "GET /entities/code-batch": () => ({ body: { items: [] } }),
    [create]: (call) => {
      const { count } = call.body as { count: number };
      return { body: batch({ issued: count, used: 0, links: Array.from({ length: count }, (_, i) => `https://guest.test/bag?code=code${i + 1}`) }) };
    },
    ...extra,
  });
}

async function open(s = server()) {
  const view = renderApp({ route: "/bag-codes", session: ownerSession(), server: s });
  await screen.findByRole("heading", { name: "Bag codes" });
  return view;
}
const issue = async () => userEvent.click(await screen.findByRole("button", { name: "Issue and print" }));

describe("issuing Bag codes", () => {
  it("issues whole sheets and shows 12 different cards on each", async () => {
    const s = server();
    const { container } = await open(s);
    await userEvent.selectOptions(await screen.findByLabelText("How many to print"), "3 sheets — 36 codes");
    await issue();
    await screen.findByRole("heading", { name: "36 codes are ready" });
    const call = s.find(create)[0];
    expect(call?.body).toEqual({ programId: "prg_1", counter: "stamps", count: 36 });
    expect(call?.headers.get("idempotency-key")).toBeTruthy();
    const pages = container.querySelectorAll(".ncf-print-page");
    expect(pages).toHaveLength(3);
    for (const page of pages) expect(page.querySelectorAll("svg.ncf-qr-code")).toHaveLength(12);
    expect(screen.getByText("guest.test/bag?code=code36")).toBeTruthy();
    expect(screen.getAllByText("Кофейня A", { selector: ".ncf-print-page__business" })).toHaveLength(36);
    expect(screen.queryByRole("heading", { name: "Code batches" })).toBeNull();
  });

  it("prints in another language", async () => {
    await open();
    await issue();
    await userEvent.selectOptions(await screen.findByLabelText("Print language"), "Deutsch");
    expect(screen.getAllByText("Kamera darauf richten: +1 Stempel")).toHaveLength(24);
    expect(screen.getByRole("button", { name: "Print" })).toBeTruthy();
  });

  it("asks before leaving without printing, by the button and by the menu", async () => {
    const { router } = await open();
    await issue();
    await userEvent.click(await screen.findByRole("button", { name: "Back to the list" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("heading", { name: "24 codes are ready" })).toBeTruthy();

    await userEvent.click(screen.getByRole("link", { name: "Card imports" }));
    const dialog = await screen.findByRole("dialog");
    expect(router.state.location.pathname).toBe("/bag-codes");
    await userEvent.click(within(dialog).getByRole("button", { name: "Leave" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/card-imports"));
  });

  it("goes back without a question after printing", async () => {
    await open();
    await issue();
    await userEvent.click(await screen.findByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Back to the list" }));
    expect(await screen.findByRole("heading", { name: "Code batches" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("explains the quota and repeats a failed request with the same key", async () => {
    let answer: Reply = { status: 500, body: errorBody("INTERNAL") };
    const s = server({ [create]: () => answer });
    await open(s);
    await issue();
    await screen.findByRole("alert");
    answer = { status: 422, body: errorBody("QUOTA_EXCEEDED", { quota: "bagCodes.max", limit: 5000 }) };
    await issue();
    expect(await screen.findByText(/Too many unused codes/)).toBeTruthy();
    const keys = s.find(create).map((c) => c.headers.get("idempotency-key"));
    expect(keys[1]).toBe(keys[0]);
  });

  it("needs an active Program without cashback", async () => {
    const points = docsProgram({ counters: { points: { carryOver: true, earn: { basisPoints: 500 } } } });
    await open(server({ "GET /entities/program": () => ({ body: { items: [points] } }) }));
    expect(await screen.findByText(/You need an active program with stamps/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Issue and print" })).toBeNull();
  });
});

describe("Code batches", () => {
  it("lists them newest first and cancels an active one after a confirmation", async () => {
    let first = batch();
    const s = server({
      "GET /entities/code-batch": () => ({ body: { items: [first, batch({ id: "cbt_2", issued: 12, used: 12, status: "expired" })] } }),
      [cancel]: () => {
        first = batch({ status: "cancelled" });
        return { body: first };
      },
    });
    await open(s);
    const rows = within(await screen.findByRole("table", { name: "Code batches" })).getAllByRole("row");
    expect(rows[1]?.textContent).toContain("12 of 12");
    expect(within(rows[1] as HTMLElement).queryByRole("button")).toBeNull();
    expect(rows[2]?.textContent).toContain("3 of 24");
    await userEvent.click(within(rows[2] as HTMLElement).getByRole("button", { name: "Cancel" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("21 unused codes will stop working");
    expect(s.find(cancel)).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel the batch" }));
    expect(await screen.findByText("Cancelled")).toBeTruthy();
    expect(s.find(cancel)[0]?.body).toEqual({ codeBatchId: "cbt_1" });
  });

  it("is closed for a Cashier", async () => {
    const s = server();
    renderApp({ route: "/bag-codes", session: cashierSession(), server: s });
    await screen.findByRole("navigation", { name: "Main navigation" });
    expect(s.find(create)).toHaveLength(0);
    expect(screen.queryByRole("heading", { name: "Bag codes" })).toBeNull();
  });
});
