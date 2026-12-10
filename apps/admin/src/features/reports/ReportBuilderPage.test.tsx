import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cashierSession, errorBody, fakeServer, location, owner, ownerSession, register, renderApp, sessionWithFeatures, type Handler } from "../../test-utils.tsx";

const paid = sessionWithFeatures(["reports.builder"]);
const report = {
  v: 1,
  query: { dataset: "scans", measures: ["count"], dimensions: ["locationId"], filters: [{ field: "createdAt", op: "gte", value: "-30d" }] },
  view: { type: "bar", x: "locationId", y: "count" },
};
const saved = (id: string, title: string, r: unknown = report) => ({ id, attrs: { owner: { title, report: r } }, createdAt: "2026-12-01T09:00:00Z" });

function server(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/location": () => ({ body: { items: [location(), location({ id: "loc_2", name: "Тверская, 7", timezone: "Europe/Moscow" })] } }),
    "GET /entities/register": () => ({ body: { items: [register()] } }),
    "GET /entities/staff": () => ({ body: { items: [owner()] } }),
    "POST /query": () => ({
      body: {
        columns: [
          { name: "locationId", type: "string" },
          { name: "count", type: "number" },
        ],
        rows: [
          ["loc_1", 4],
          ["loc_2", 9],
        ],
        truncated: false,
      },
    }),
    "POST /entities/x-report": (call) => ({ status: 201, body: { id: "ent_9", ...(call.body as object), createdAt: "2026-12-09T09:00:00Z" } }),
    "GET /entities/x-report/ent_1": () => ({ body: saved("ent_1", "По точкам") }),
    "PATCH /entities/x-report/ent_1/attrs": () => ({ body: saved("ent_1", "Визиты по точкам") }),
    ...extra,
  });
}

async function openBuilder(route = "/reports/builder", s = server(), session = paid) {
  const view = renderApp({ route, session, server: s });
  await screen.findByRole("heading", { level: 1 });
  await waitFor(() => expect(screen.queryAllByRole("status", { name: /Loading/ })).toHaveLength(0));
  return view;
}

const choose = (label: string | RegExp, option: string, root: HTMLElement = document.body) => userEvent.selectOptions(within(root).getByLabelText(label), option);

describe("ReportBuilderPage", () => {
  it("is locked without the plan feature and sends nothing", async () => {
    const s = server();
    await openBuilder("/reports/builder", s, ownerSession());
    expect(screen.getByText(/available on a paid plan/)).toBeTruthy();
    // The menu's unread Feedback badge is not the builder's.
    expect(s.calls.filter((c) => c.path !== "/meta" && c.path !== "/auth/session" && c.path !== "/entities/feedback")).toEqual([]);
  });

  it("previews the report in the business time zone", async () => {
    const s = server();
    await openBuilder("/reports/builder", s);
    await choose("Data", "Visits");
    await choose("Breakdown", "Location");
    await userEvent.click(screen.getByRole("radio", { name: "Bars" }));
    await userEvent.click(screen.getByRole("button", { name: "Show" }));
    const preview = await screen.findByRole("region", { name: "Preview" });
    expect(s.find("POST /query")[0]?.body).toEqual({
      dataset: "scans",
      measures: ["count"],
      dimensions: ["locationId"],
      filters: [{ field: "createdAt", op: "gte", value: "-30d" }],
      timeZone: "Europe/Moscow",
    });
    const rows = within(within(preview).getByRole("table"))
      .getAllByRole("row")
      .slice(1)
      .map((r) => r.textContent);
    expect(rows).toEqual(["Ленина, 14", "Тверская, 79"]);
  });

  it("shows a refused condition next to it", async () => {
    const s = server({ "POST /query": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "filters.1" }) }) });
    await openBuilder("/reports/builder", s);
    await choose("Data", "Operations");
    await userEvent.click(screen.getByRole("button", { name: "Add condition" }));
    const condition = screen.getByRole("group", { name: "Condition 1" });
    await choose("Field", "Kind", condition);
    await choose("Value", "Accrual", condition);
    await userEvent.click(screen.getByRole("button", { name: "Show" }));
    expect(await within(condition).findByText("The server did not accept this condition")).toBeTruthy();
    expect(s.find("POST /query")[0]?.body).toMatchObject({ filters: [{ field: "createdAt" }, { field: "kind", op: "eq", value: "accrual" }] });
  });

  it("saves a new report and returns to Statistics", async () => {
    const s = server();
    const { router } = await openBuilder("/reports/builder", s);
    await userEvent.type(screen.getByLabelText("Title"), "Визиты по точкам");
    await choose("Data", "Visits");
    await choose("Breakdown", "Location");
    await userEvent.click(screen.getByRole("radio", { name: "Bars" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/reports"));
    const create = s.find("POST /entities/x-report");
    expect(create).toHaveLength(1);
    expect(create[0]?.body).toEqual({ attrs: { owner: { title: "Визиты по точкам", report } } });
  });

  it("checks the form before saving", async () => {
    const s = server();
    await openBuilder("/reports/builder", s);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Enter a title")).toBeTruthy();
    expect(s.find("POST /entities/x-report")).toHaveLength(0);
  });

  it("edits a saved report with one merge patch", async () => {
    const s = server();
    const { router } = await openBuilder("/reports/builder/ent_1", s);
    expect(screen.getByRole("heading", { level: 1, name: "Edit report" })).toBeTruthy();
    const title = screen.getByLabelText("Title");
    expect((title as HTMLInputElement).value).toBe("По точкам");
    await userEvent.clear(title);
    await userEvent.type(title, "Визиты по точкам");
    await choose("Period", "90 days");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/reports"));
    const patches = s.find("PATCH /entities/x-report/ent_1/attrs");
    expect(patches).toHaveLength(1);
    expect(patches[0]?.body).toEqual({ scope: "owner", patch: { title: "Визиты по точкам", report: { query: { filters: [{ field: "createdAt", op: "gte", value: "-90d" }] } } } });
  });

  it("opens a report it cannot edit read-only", async () => {
    const s = server({ "GET /entities/x-report/ent_1": () => ({ body: saved("ent_1", "Особый", { ...report, query: { ...report.query, order: [{ field: "count", dir: "desc" }] } }) }) });
    await openBuilder("/reports/builder/ent_1", s);
    expect(screen.getByText(/cannot be edited in the builder/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("explains a report that is too large", async () => {
    const s = server({ "POST /entities/x-report": () => ({ status: 403, body: errorBody("QUOTA_EXCEEDED", { quota: "attrs.maxBytes", limit: 4096 }) }) });
    await openBuilder("/reports/builder", s);
    await userEvent.type(screen.getByLabelText("Title"), "Большой");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("The report is too large")).toBeTruthy();
  });

  it("repeats a failed save with the same Idempotency-Key", async () => {
    let failures = 1;
    const s = server({
      "POST /entities/x-report": (call) => (failures-- > 0 ? { status: 500, body: errorBody("INTERNAL") } : { status: 201, body: { id: "ent_9", ...(call.body as object), createdAt: "2026-12-09T09:00:00Z" } }),
    });
    const { router } = await openBuilder("/reports/builder", s);
    await userEvent.type(screen.getByLabelText("Title"), "Отчёт");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("button", { name: "Retry" });
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/reports"));
    const keys = s.find("POST /entities/x-report").map((c) => c.headers.get("Idempotency-Key"));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it("never shows the previous report after switching to another", async () => {
    let release: () => void = () => {};
    const second = new Promise<void>((resolve) => (release = resolve));
    const s = server({
      "GET /entities/x-report/ent_2": async () => {
        await second;
        return { body: saved("ent_2", "Второй") };
      },
    });
    const { router } = await openBuilder("/reports/builder/ent_1", s);
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("По точкам");
    await router.navigate("/reports/builder/ent_2");
    await waitFor(() => expect(screen.queryByDisplayValue("По точкам")).toBeNull());
    release();
    expect(await screen.findByDisplayValue("Второй")).toBeTruthy();
  });

  it("is for the Owner only", async () => {
    const { router } = renderApp({ route: "/reports/builder", session: cashierSession(), server: server() });
    await waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
  });
});
