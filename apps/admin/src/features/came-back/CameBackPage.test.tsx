import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { broadcast, cashierSession, errorBody, fakeServer, location, ownerSession, renderApp, type Handler, type ServerCall } from "../../test-utils.tsx";

type Body = { dataset: string; dimensions: string[]; filters: { field: string; op: string; value?: unknown }[] };

const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 24 * 3600_000).toISOString();
const reply = (rows: unknown[][], truncated = false) => ({ body: { columns: [], rows, truncated } });

/** A Broadcast 10 days ago: 🅰 was away and came back, 🅱 is a regular, 🅲 did not come. A win-back 2 days ago: 🅳 has not come yet. */
function answer(receipts: unknown[][] = []) {
  return (call: ServerCall) => {
    const { dataset, dimensions } = call.body as Body;
    if (dataset === "scans")
      return reply([
        ["scn_1", "cus_a", at(40)],
        ["scn_2", "cus_a", at(8)],
        ["scn_3", "cus_b", at(11)],
        ["scn_4", "cus_b", at(9)],
      ]);
    if (dataset === "operations") return reply(receipts);
    if (dimensions.includes("broadcastId")) return reply(["a", "b", "c"].map((c) => [`ntf_${c}`, `cus_${c}`, "brc_1", at(10)]));
    return reply([["ntf_d", "cus_d", "reminder.winBack", at(2)]]);
  };
}

function server(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "POST /query": answer(),
    "GET /entities/location": () => ({ body: { items: [location({ timezone: "UTC" })] } }),
    "GET /entities/broadcast": () => ({ body: { items: [broadcast({ status: "sent" })] } }),
    ...extra,
  });
}

const open = (fake = server(), route = "/reports/came-back") => renderApp({ route, session: ownerSession(), server: fake });
const table = () => screen.findByRole("table", { name: "By message" });
const cells = (row: HTMLElement) => within(row).getAllByRole("cell").map((c) => c.textContent);
const queries = (calls: ServerCall[]) => calls.filter((c) => c.path === "/query").map((c) => c.body as Body);

describe("CameBackPage", () => {
  it("shows how many guests came back and a row per message", async () => {
    open();
    const rows = await table();
    expect(cells(within(rows).getByRole("row", { name: /Новое меню/ }))).toEqual(["3", "2", "2", "1"]);
    const winBack = within(rows).getByRole("row", { name: /We miss you/ });
    expect(cells(winBack)).toEqual(["1", "0", "1", "0"]);
    expect(within(winBack).getByText(/Still counting/)).toBeTruthy();
    expect(within(within(rows).getByRole("row", { name: /Новое меню/ })).queryByText(/Still counting/)).toBeNull();
    const total = screen.getByRole("region", { name: "Came back" });
    expect(within(total).getByText("1")).toBeTruthy();
    expect(within(total).getByText(/who got one: 3\./)).toBeTruthy();
  });

  it("shows receipts only when there are some", async () => {
    const view = open();
    await table();
    expect(screen.queryByText(/Receipts/)).toBeNull();
    view.unmount();
    open(server({ "POST /query": answer([["op_1", "cus_a", at(8), 49990], ["op_2", "cus_b", at(9), 100000]]) }));
    expect(cells(within(await table()).getByRole("row", { name: /Новое меню/ })).at(-1)).toMatch(/499\.90/);
    expect(within(screen.getByRole("region", { name: "Receipts of these guests" })).getByText(/499\.90/)).toBeTruthy();
  });

  it("changes the period", async () => {
    const { server: fake, router } = open();
    await table();
    await userEvent.selectOptions(screen.getByLabelText("Period"), "90 days");
    await waitFor(() => expect(queries(fake.calls)).toHaveLength(8));
    expect(router.state.location.search).toBe("?period=90");
    expect(await table()).toBeTruthy();
  });

  it("explains what to do without messages", async () => {
    open(server({ "POST /query": () => reply([]) }));
    expect(await screen.findByText(/No broadcasts or reminders were sent/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Create a broadcast" }).getAttribute("href")).toBe("/broadcasts");
    expect(screen.getByRole("link", { name: "Turn on reminders in a program" }).getAttribute("href")).toBe("/programs");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows no numbers when the rows are incomplete", async () => {
    open(server({ "POST /query": () => reply([], true) }));
    expect(await screen.findByText(/too much data/)).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("names a Broadcast that is not in the list", async () => {
    open(server({ "GET /entities/broadcast": () => ({ body: { items: [] } }) }));
    expect(within(await table()).getByRole("row", { name: /Deleted broadcast/ })).toBeTruthy();
  });

  it("offers a retry after an error", async () => {
    let broken = true;
    open(server({ "POST /query": (call) => (broken ? { status: 500, body: errorBody("INTERNAL") } : answer()(call)) }));
    const retry = await screen.findByRole("button", { name: "Retry" });
    broken = false;
    await userEvent.click(retry);
    expect(await table()).toBeTruthy();
  });

  it("is closed to a Cashier and linked from Statistics", async () => {
    const fake = server();
    const view = renderApp({ route: "/reports/came-back", session: cashierSession(), server: fake });
    await waitFor(() => expect(view.router.state.location.pathname).not.toBe("/reports/came-back"));
    expect(queries(fake.calls)).toHaveLength(0);
    view.unmount();
    open(server(), "/reports");
    expect((await screen.findByRole("link", { name: "Guests who came back" })).getAttribute("href")).toBe("/reports/came-back");
  });
});
