import type { ReportDefinition } from "@nextcupfree/reports";
import { stubChromeIntl } from "@nextcupfree/ui/testing";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import {
  customerEntity,
  docsProgram,
  errorBody,
  fakeServer,
  filterOf,
  location,
  owner,
  ownerSession,
  pointsProgram,
  renderApp,
  renderWithProviders,
  sessionWithFeatures,
  type Handler,
  type ServerCall,
} from "../../test-utils.tsx";
import { ReportCard } from "./ReportCard.tsx";

type Body = { dataset: string; measures?: string[]; dimensions?: string[]; filters?: { field: string; value?: unknown }[]; timeZone?: string };

const count = [{ name: "count", type: "number" }];
const byTime = (name = "count") => [
  { name: "createdAt", type: "time" },
  { name, type: "number" },
];

const byId = (field: string, name = "count") => [
  { name: field, type: "string" },
  { name, type: "number" },
];

function result(columns: unknown[], rows: unknown[][]) {
  return { body: { columns, rows, truncated: false } };
}

/** Answers every report of packages/reports by its query. */
function answer(call: ServerCall) {
  const q = call.body as Body;
  const filters = q.filters ?? [];
  const since = filters.find((f) => f.field === "createdAt")?.value;
  switch (q.dataset) {
    case "customers": {
      if (q.dimensions) return result(byTime(), [["2026-11-30T00:00:00Z", 2]]);
      if (filters.some((f) => f.field === "pushReady")) return result(count, [[7]]);
      const retention = { "-7d": [3, 12], "-30d": [0, 0], "-90d": [5, 10] }[String(since)];
      if (retention) return result(count, [[filters.length === 2 ? retention[0] : retention[1]]]);
      return result(count, [[42]]);
    }
    case "notifications":
      return result(count, [[5]]);
    case "scans":
      if (q.dimensions?.[0] === "customerId")
        return result(
          [
            { name: "customerId", type: "string" },
            { name: "count", type: "number" },
          ],
          [
            ["cus_1", 9],
            ["cus_2", 4],
            ["cus_gone", 2],
          ],
        );
      if (q.dimensions?.[0] === "locationId") return result(byId("locationId"), [["loc_2", 8], ["loc_1", 5], [null, 1]]);
      if (since === "-30d") return result(byTime(), [["2026-12-07T21:00:00Z", 3]]);
      return result(byTime(), [
        ["2026-12-06T21:00:00Z", 2],
        ["2026-12-13T21:00:00Z", 5],
      ]);
    case "operations":
      if (q.measures?.[0] === "avg:receiptAmount") return result([{ name: "avg:receiptAmount", type: "number" }], [[123450]]);
      if (q.measures?.[0] === "sum:receiptAmount") return result(byTime("sum:receiptAmount"), [["2026-11-30T00:00:00Z", 49990]]);
      if (q.dimensions?.[0] === "staffId") return result(byId("staffId", "sum:amount"), [["stf_owner", 30], ["stf_2", 12]]);
      return result(byTime("sum:amount"), []);
    case "redemptions":
      if (q.dimensions?.[0] === "staffId") return result(byId("staffId"), [["stf_owner", 2]]);
      return result(byTime(), [["2026-11-30T00:00:00Z", 1]]);
    case "feedback": {
      const measure = q.measures?.[0] ?? "count";
      if (measure === "count" && !q.dimensions) return result(count, [[filters.some((f) => f.field === "rating") ? 3 : 12]]);
      if (measure === "count") return result([{ name: "rating", type: "number" }, count[0]], [[2, 3], [5, 9]]);
      if (!q.dimensions) return result([{ name: measure, type: "number" }], [[4.25]]);
      if (q.dimensions[0] === "createdAt") return result(byTime(measure), [["2026-12-06T21:00:00Z", 3], ["2026-12-13T21:00:00Z", 5]]);
      if (q.dimensions[0] === "locationId") return result(byId("locationId", measure), [["loc_2", 3.5], ["loc_1", 4]]);
      return result(byId("staffId", measure), [["stf_2", 2], [null, 4.96]]);
    }
    default:
      return result(byTime(), [["2026-11-30T00:00:00Z", 1]]);
  }
}

function server(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/location": () => ({ body: { items: [location(), location({ id: "loc_2", name: "Тверская, 7", timezone: "Europe/Moscow" })] } }),
    "GET /entities/customer": () => ({ body: { items: [customerEntity(), customerEntity({ id: "cus_2", marker: "🐻 12" })] } }),
    "GET /entities/staff": () => ({ body: { items: [owner(), owner({ id: "stf_2", role: "cashier", displayName: "Вера" })] } }),
    "GET /entities/program": () => ({ body: { items: [docsProgram()] } }),
    "POST /query": answer,
    ...extra,
  });
}

const card = (name: string) => screen.getByRole("region", { name });

const paid = sessionWithFeatures(["reports.builder"]);

async function openPage(s = server(), session = ownerSession()) {
  const view = renderApp({ route: "/reports", session, server: s });
  await screen.findByRole("heading", { level: 1, name: "Statistics" });
  await waitFor(() => expect(screen.queryAllByRole("status")).toHaveLength(0));
  return view;
}

describe("ReportsPage", () => {
  it("shows one card per report in layout order, in the business time zone", async () => {
    const s = server();
    await openPage(s);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Customers",
      "Subscribers",
      "Reminders in 30 days",
      "Retention, 7 days",
      "Retention, 30 days",
      "Retention, 90 days",
      "New customers",
      "Visits",
      "Stamps given",
      "Rewards redeemed",
      "Busiest days",
      "Visits by location",
      "Guests by location",
      "Stamps by cashier",
      "Rewards by cashier",
      "Average rating",
      "Low ratings",
      "Feedback by rating",
      "Rating by week",
      "Rating by location",
      "Rating by cashier",
      "Top guests",
      "Saved reports",
    ]);
    const queries = s.find("POST /query");
    expect(queries).toHaveLength(20);
    expect(queries.every((c) => (c.body as Body).timeZone === "Europe/Moscow")).toBe(true);
  });

  it("shows the reports of the mechanics in use, with bills in rubles", async () => {
    const s = server({
      "GET /entities/program": () => ({ body: { items: [pointsProgram(), docsProgram({ id: "prg_2", active: false })] } }),
    });
    await openPage(s);
    const titles = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(titles).toContain("Points given");
    expect(titles).toContain("Bills with points");
    expect(titles).not.toContain("Stamps given");
    expect(titles).not.toContain("Stamps by cashier");
    expect(within(card("Average bill")).getByText(/1,234\.50 ₽/)).toBeTruthy();
    expect(within(card("Bills with points")).getByText("499.90 ₽")).toBeTruthy();
  });

  it("locks the breakdowns on the free plan and runs nothing for them", async () => {
    const s = server();
    await openPage(s);
    for (const name of ["Visits by location", "Guests by location", "Stamps by cashier", "Rewards by cashier", "Rating by location", "Rating by cashier"]) {
      expect(within(card(name)).getByText(/Available on a paid plan/)).toBeTruthy();
    }
    const dims = s.find("POST /query").map((c) => (c.body as Body).dimensions?.[0]);
    expect(dims).not.toContain("locationId");
    expect(dims).not.toContain("staffId");
    expect(s.find("GET /entities/staff")).toHaveLength(0);
    expect(screen.getByRole("link", { name: /Report builder/ }).textContent).toContain("🔒");
  });

  it("labels the breakdowns with Location and Staff names", async () => {
    const s = server();
    await openPage(s, paid);
    const rows = (name: string) =>
      within(within(card(name)).getByRole("table"))
        .getAllByRole("row")
        .slice(1)
        .map((r) => r.textContent);
    expect(rows("Visits by location")).toEqual(["Тверская, 7" + "8", "Ленина, 1" + "5", "No location" + "1"]);
    expect(rows("Stamps by cashier")).toEqual(["Анна30", "Вера12"]);
    expect(rows("Rewards by cashier")).toEqual(["Анна2"]);
    expect(s.find("GET /entities/staff")).toHaveLength(1);
    expect(s.find("GET /entities/location")).toHaveLength(1);
    expect(screen.getByRole("link", { name: /Report builder/ }).textContent).not.toContain("🔒");
  });

  it("shows numbers and ratios", async () => {
    await openPage();
    expect(within(card("Customers")).getByText("42")).toBeTruthy();
    expect(within(card("Subscribers")).getByText("7")).toBeTruthy();
    expect(within(card("Reminders in 30 days")).getByText("5")).toBeTruthy();
    expect(within(card("Retention, 7 days")).getByText("25%")).toBeTruthy();
    expect(within(card("Retention, 7 days")).getByText("3 of 12 customers")).toBeTruthy();
    expect(within(card("Retention, 30 days")).getByText("—")).toBeTruthy();
    expect(within(card("Retention, 90 days")).getByText("50%")).toBeTruthy();
  });

  it("shows days, dates and numbers in Kazakh without the browser's data", async () => {
    const restore = stubChromeIntl();
    try {
      renderApp({ route: "/reports", session: paid, server: server({ "GET /entities/program": () => ({ body: { items: [pointsProgram()] } }) }), locale: "kk" });
      await waitFor(() => expect(screen.queryAllByRole("status")).toHaveLength(0));
      expect(await screen.findByRole("rowheader", { name: "дүйсенбі" })).toBeTruthy();
      expect(screen.getAllByText("25%").length).toBeGreaterThan(0);
      expect(screen.getByText("4,3")).toBeTruthy();
      expect(screen.getAllByRole("rowheader", { name: "2026 ж. 08 жел." }).length).toBeGreaterThan(0);
      expect(screen.getByText(/^1 234,50 ₽$/)).toBeTruthy();
    } finally {
      restore();
    }
  });

  it("shows ratings with one decimal, the trend on the axis 1–5, and links to all Feedback statistics", async () => {
    await openPage(server(), paid);
    expect(within(card("Average rating")).getByText("4.3")).toBeTruthy();
    expect(within(card("Low ratings")).getByText("25%")).toBeTruthy();
    expect(within(card("Low ratings")).getByText("3 of 12 ratings")).toBeTruthy();
    const rows = (name: string) => within(within(card(name)).getByRole("table")).getAllByRole("row").map((r) => r.textContent);
    expect(rows("Feedback by rating")).toEqual(["RatingFeedback by rating", "23", "59"]);
    expect(rows("Rating by location").slice(1)).toEqual(["Тверская, 73.5", "Ленина, 14.0"]);
    expect(rows("Rating by cashier").slice(1)).toEqual(["Вера2.0", "No cashier5.0"]);
    const points = Array.from(card("Rating by week").querySelectorAll("circle")).map((c) => c.getAttribute("cy"));
    expect(points).toEqual(["50", "0"]);
    expect(screen.getByRole("link", { name: "All feedback statistics" }).getAttribute("href")).toBe("/feedback/stats");
  });

  it("draws charts with a data table in local dates", async () => {
    await openPage();
    const visits = card("Visits");
    expect(visits.querySelector("svg[aria-hidden='true']")).toBeTruthy();
    const table = within(visits).getByRole("table");
    expect(within(table).getByRole("rowheader", { name: "Dec 8, 2026" })).toBeTruthy();
    expect(within(table).getByRole("cell", { name: "3" })).toBeTruthy();
    expect(within(card("New customers")).getByRole("rowheader", { name: "Week of Nov 30, 2026" })).toBeTruthy();
  });

  it("folds the busiest days into days of the week", async () => {
    await openPage();
    const rows = within(within(card("Busiest days")).getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.textContent)).toEqual(["Monday7", "Tuesday0", "Wednesday0", "Thursday0", "Friday0", "Saturday0", "Sunday0"]);
  });

  it("lists top guests with their markers from one customer list call", async () => {
    const s = server();
    await openPage(s);
    const top = card("Top guests");
    const items = within(top).getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual(["🦊 479 visits", "🐻 124 visits", "Deleted guest2 visits"]);
    const lists = s.find("GET /entities/customer");
    expect(lists).toHaveLength(1);
    expect(filterOf(lists[0]!)).toEqual([{ field: "id", op: "in", value: ["cus_1", "cus_2", "cus_gone"] }]);
  });

  it("shows an empty state", async () => {
    await openPage();
    expect(within(card("Stamps given")).getByText("No data yet")).toBeTruthy();
    expect(card("Stamps given").querySelector("svg")).toBeNull();
  });

  it("retries only the card that failed", async () => {
    let failures = 1;
    const s = server({
      "POST /query": (call) => {
        if ((call.body as Body).dataset === "redemptions" && failures-- > 0) return { status: 500, body: errorBody("INTERNAL") };
        return answer(call);
      },
    });
    await openPage(s);
    const redemptions = card("Rewards redeemed");
    const before = s.find("POST /query").length;
    await userEvent.click(within(redemptions).getByRole("button", { name: "Retry" }));
    expect(await within(redemptions).findByRole("table")).toBeTruthy();
    expect(s.find("POST /query").length).toBe(before + 1);
  });
});

const savedReport = (id: string, owner: unknown, createdAt = "2026-12-01T09:00:00Z") => ({ id, attrs: { owner }, createdAt });
const visitsByLocation = {
  v: 1,
  query: { dataset: "scans", measures: ["count"], dimensions: ["locationId"], filters: [{ field: "createdAt", op: "gte", value: "-30d" }] },
  view: { type: "bar", x: "locationId", y: "count" },
};

function withSaved(extra: Record<string, Handler> = {}) {
  return server({
    "GET /entities/x-report": () => ({
      body: {
        items: [savedReport("ent_2", { title: "Сломанный" }, "2026-12-02T00:00:00Z"), savedReport("ent_1", { title: "Мои визиты", report: visitsByLocation })],
      },
    }),
    "DELETE /entities/x-report/ent_1": () => ({ status: 204 }),
    ...extra,
  });
}

describe("Saved reports", () => {
  const section = () => screen.getByRole("region", { name: "Saved reports" });

  it("shows each Saved report with its chart, oldest first", async () => {
    await openPage(withSaved(), paid);
    const mine = within(section()).getByRole("region", { name: "Мои визиты" });
    const rows = within(within(mine).getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((r) => r.textContent)).toEqual(["Тверская, 78", "Ленина, 15", "No location1"]);
    expect(within(mine).getByRole("link", { name: "Edit" }).getAttribute("href")).toBe("/reports/builder/ent_1");
    const names = within(section())
      .getAllByRole("heading", { level: 3 })
      .map((h) => h.textContent);
    expect(names).toEqual(["Мои визиты", "Сломанный"]);
    expect(within(section()).getByText("This report cannot be shown")).toBeTruthy();
  });

  it("deletes a Saved report after a confirmation", async () => {
    const s = withSaved();
    await openPage(s, paid);
    const mine = within(section()).getByRole("region", { name: "Мои визиты" });
    await userEvent.click(within(mine).getByRole("button", { name: "Delete" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(within(section()).queryByRole("region", { name: "Мои визиты" })).toBeNull());
    expect(s.find("DELETE /entities/x-report/ent_1")).toHaveLength(1);
    expect(s.find("DELETE /entities/x-report/ent_1")[0]?.headers.get("Idempotency-Key")).toBeTruthy();
  });

  it("locks Saved reports on a plan without the builder but still deletes them", async () => {
    const s = withSaved();
    await openPage(s);
    const mine = within(section()).getByRole("region", { name: "Мои визиты" });
    expect(within(mine).getByText(/Available on a paid plan/)).toBeTruthy();
    expect(s.find("POST /query").filter((c) => (c.body as Body).dimensions?.[0] === "locationId")).toHaveLength(0);
    expect(within(mine).getByRole("button", { name: "Delete" })).toBeTruthy();
  });

  it("keeps Statistics when the Saved reports fail to load and retries them", async () => {
    let failures = 1;
    const s = withSaved({
      "GET /entities/x-report": () =>
        failures-- > 0
          ? { status: 500, body: errorBody("INTERNAL") }
          : { body: { items: [savedReport("ent_1", { title: "Мои визиты", report: visitsByLocation })] } },
    });
    await openPage(s, paid);
    expect(within(card("Customers")).getByText("42")).toBeTruthy();
    await userEvent.click(within(section()).getByRole("button", { name: "Retry" }));
    expect(await within(section()).findByRole("region", { name: "Мои визиты" })).toBeTruthy();
    expect(within(card("Customers")).getByText("42")).toBeTruthy();
  });

  it("invites to build the first report", async () => {
    await openPage(server(), paid);
    expect(within(section()).getByText(/No saved reports yet/)).toBeTruthy();
  });
});

describe("ReportCard", () => {
  it("locks a report the plan lacks and runs nothing", async () => {
    const s = fakeServer();
    const paid: ReportDefinition = { id: "paid", title: { ru: "Платный", en: "Paid" }, query: { dataset: "customers" }, view: { type: "number" }, requiresFeature: "reports.builder" };
    renderWithProviders(<ReportCard definition={paid} timeZone="UTC" features={[]} />, { server: s, session: ownerSession() });
    expect(await screen.findByText(/Available on a paid plan/)).toBeTruthy();
    expect(s.find("POST /query")).toHaveLength(0);
  });
});
