import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cashier, cashierSession, customerEntity, docsProgram, errorBody, fakeServer, location, owner, ownerSession, register, renderApp, type Handler, type ServerCall } from "../../test-utils.tsx";

type Body = { dataset: string; dimensions: string[]; filters: { field: string; op: string; value?: unknown }[] };

const yesterday = (hour: number) => {
  const at = new Date(Date.now() - 24 * 3600_000);
  at.setUTCHours(hour, 0, 0, 0);
  return at.toISOString();
};

/** Борис made 4 Accruals to one guest yesterday, the last one without a Scan; one more guest is ordinary. */
function answer(call: ServerCall) {
  const { dataset, dimensions } = call.body as Body;
  const reply = (rows: unknown[][]) => ({ body: { columns: [], rows, truncated: false } });
  if (dataset === "scans")
    return reply([
      ["scn_1", "cus_1", yesterday(6)],
      ["scn_2", "cus_1", yesterday(7)],
      ["scn_3", "cus_1", yesterday(8)],
      ["scn_4", "cus_2", yesterday(8)],
    ]);
  if (dimensions[0] === "programId") return reply([["prg_1", 5]]);
  if (dimensions[1] === "registerId")
    return reply([
      ["op_1", "reg_1", 1, null],
      ["op_2", "reg_1", 1, null],
      ["op_3", "reg_1", 1, null],
      ["op_4", null, 3, 49990],
    ]);
  return reply([
    ["op_1", "stf_cashier", "cus_1", yesterday(6)],
    ["op_2", "stf_cashier", "cus_1", yesterday(7)],
    ["op_3", "stf_cashier", "cus_1", yesterday(8)],
    ["op_4", "stf_cashier", "cus_1", yesterday(12)],
    ["op_5", "stf_cashier", "cus_2", yesterday(8)],
  ]);
}

function server(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "POST /query": answer,
    "GET /entities/location": () => ({ body: { items: [location({ timezone: "UTC" })] } }),
    "GET /entities/customer": () => ({ body: { items: [customerEntity()] } }),
    "GET /entities/staff": () => ({ body: { items: [owner(), cashier()] } }),
    "GET /entities/register": () => ({ body: { items: [register()] } }),
    "GET /entities/program": () => ({ body: { items: [docsProgram()] } }),
    ...extra,
  });
}

const open = (fake = server(), route = "/reports/accruals") => renderApp({ route, session: ownerSession(), server: fake });
const many = () => screen.findByRole("region", { name: "Many accruals to one guest" });
const unscanned = () => screen.findByRole("region", { name: "Accruals without a recent scan" });
const queries = (calls: ServerCall[]) => calls.filter((c) => c.path === "/query").map((c) => c.body as Body);

describe("AccrualControlPage", () => {
  it("shows both signals with the names of the Cashier and the guest", async () => {
    open();
    const first = await many();
    expect(within(first).getByRole("row", { name: /Борис 🦊 47 4 4/ })).toBeTruthy();
    expect(within(first).getAllByRole("row")).toHaveLength(2);
    expect(within(await unscanned()).getByRole("row", { name: /Борис 1 of 5/ })).toBeTruthy();
  });

  it("lists the Accruals of a signal on demand", async () => {
    const { server: fake } = open();
    const section = await unscanned();
    const details = () => queries(fake.calls).filter((q) => q.dimensions[1] === "registerId");
    expect(details()).toHaveLength(0);
    await userEvent.click(within(section).getByRole("button", { name: "Show accruals: Борис" }));
    const list = await within(section).findByRole("table", { name: "Show accruals: Борис" });
    const row = within(list).getAllByRole("row")[1]!;
    expect(within(row).getByText("🦊 47")).toBeTruthy();
    expect(within(row).getByText("+3")).toBeTruthy();
    expect(within(row).getByText(/499\.90/)).toBeTruthy();
    expect(details()[0]!.filters).toEqual([{ field: "id", op: "in", value: ["op_4"] }]);
    await userEvent.click(within(section).getByRole("button", { name: "Hide accruals: Борис" }));
    expect(within(section).getAllByRole("table")).toHaveLength(1);
  });

  it("changes the period", async () => {
    const { server: fake, router } = open();
    await many();
    const before = queries(fake.calls).filter((q) => q.dataset === "scans").length;
    await userEvent.selectOptions(screen.getByLabelText("Period"), "30 days");
    await many();
    expect(router.state.location.search).toBe("?period=30");
    expect(queries(fake.calls).filter((q) => q.dataset === "scans").length - before).toBe(5);
  });

  it("is calm when there is nothing to check", async () => {
    open(server({ "POST /query": () => ({ body: { columns: [], rows: [], truncated: false } }) }));
    expect(within(await many()).getByText("Nothing unusual in this period.")).toBeTruthy();
    expect(within(await unscanned()).getByText("Nothing unusual in this period.")).toBeTruthy();
  });

  it("shows no signals when the rows are incomplete", async () => {
    open(server({ "POST /query": (call) => ({ body: { columns: [], rows: [["prg_1", 1]], truncated: (call.body as Body).dimensions[0] !== "programId" } }) }));
    expect(await screen.findByText(/too many accruals/)).toBeTruthy();
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("names deleted guests and Cashiers", async () => {
    open(server({ "GET /entities/customer": () => ({ body: { items: [] } }), "GET /entities/staff": () => ({ body: { items: [owner()] } }) }));
    expect(within(await many()).getByRole("row", { name: /Deleted cashier Deleted guest 4 4/ })).toBeTruthy();
  });

  it("fails instead of calling guests deleted when their list does not load", async () => {
    open(server({ "GET /entities/customer": () => ({ status: 500, body: errorBody("INTERNAL") }) }));
    expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy();
    expect(screen.queryByText("Deleted guest")).toBeNull();
  });

  it("offers a retry after an error", async () => {
    let broken = true;
    open(server({ "POST /query": (call) => (broken ? { status: 500, body: errorBody("INTERNAL") } : answer(call)) }));
    const retry = await screen.findByRole("button", { name: "Retry" });
    broken = false;
    await userEvent.click(retry);
    expect(await many()).toBeTruthy();
  });

  it("is closed to a Cashier and linked from Statistics", async () => {
    const fake = server();
    const view = renderApp({ route: "/reports/accruals", session: cashierSession(), server: fake });
    await waitFor(() => expect(view.router.state.location.pathname).not.toBe("/reports/accruals"));
    expect(queries(fake.calls)).toHaveLength(0);
    view.unmount();
    open(server({ "GET /entities/program": () => ({ body: { items: [] } }) }), "/reports");
    expect((await screen.findByRole("link", { name: "Accruals worth checking" })).getAttribute("href")).toBe("/reports/accruals");
  });
});
