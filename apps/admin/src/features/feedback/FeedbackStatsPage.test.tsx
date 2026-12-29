import { stubChromeIntl } from "@nextcupfree/ui/testing";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Query } from "../../shared/types.ts";
import { cashier, cashierSession, errorBody, fakeServer, location, ownerSession, renderApp, sessionWithFeatures, type Reply } from "../../test-utils.tsx";

const day = 24 * 60 * 60 * 1000;
/** One moment for all answers: the page joins the hours of two queries by their exact time. */
const at = new Date(Date.now() - day).toISOString();
const has = (q: Query, field: string, op?: string) => Boolean(q.filters?.some((f) => f.field === field && (!op || f.op === op)));
const previous = (q: Query) => has(q, "createdAt", "lt");

/** Answers by the shape of the query: 10 ratings now (average 4.2), 8 before (average 3.5). */
function rowsOf(q: Query): unknown[][] {
  if (q.dataset === "operations") return [[previous(q) ? 10 : 20]];
  if (q.measures?.[0] === "countDistinct:customerId") return [[previous(q) ? 1 : 5]];
  if (q.dataset === "feedbackReasons") return [["taste", 5, 4], ["speed", 2, 3], ["price", 1, 1]];
  if (!q.dimensions) return [[has(q, "resolvedAt") ? 1 : 3]];
  const [first] = q.dimensions;
  if (first === "rating") return previous(q) ? [[3, 4], [4, 4]] : [[1, 1], [3, 2], [5, 7]];
  if (first === "locationId") return [["loc_1", 5, 6], ["loc_2", 1, 5], [null, 4, 1]];
  if (first === "staffId") return [["stf_cashier", 5, 5], ["stf_gone", 2, 6]];
  return has(q, "rating") ? [[at, 3]] : [[at, 10, 42]];
}

function statsServer(answer: (q: Query) => Reply | undefined = () => undefined) {
  return fakeServer({
    "GET /entities/location": () => ({ body: { items: [location({ timezone: "Europe/Moscow" }), location({ id: "loc_2", name: "Мира, 5" })] } }),
    "GET /entities/staff": () => ({ body: { items: [cashier()] } }),
    "POST /query": (call) => answer(call.body as Query) ?? { body: { columns: [], rows: rowsOf(call.body as Query), truncated: false } },
  });
}

const queries = (server: ReturnType<typeof statsServer>) => server.find("POST /query").map((c) => c.body as Query);
const paid = () => sessionWithFeatures(["reports.builder"]);
const block = (name: string) => screen.findByRole("region", { name });
const rowsIn = (table: HTMLElement) => within(table).getAllByRole("row").slice(1).map((r) => Array.from(r.children).map((c) => c.textContent?.trim()));

describe("FeedbackStatsPage", () => {
  it("is for the Owner only", async () => {
    const server = statsServer();
    const { router } = renderApp({ route: "/feedback/stats", session: cashierSession(), server });
    await waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
    expect(queries(server)).toEqual([]);
  });

  it("shows the totals with the change against the previous period", async () => {
    renderApp({ route: "/feedback/stats", session: ownerSession(), server: statsServer() });
    const summary = await block("Summary");
    const tile = async (label: string) => (await within(summary).findByText(label)).parentElement!.textContent;
    expect(await tile("Average rating")).toBe("Average rating4.2+0.7 vs the previous period");
    expect(await tile("Feedback")).toBe("Feedback10+25% vs the previous period");
    expect(await tile("Share of ratings 4–5")).toBe("Share of ratings 4–570%+20 pp vs the previous period");
    expect(await tile("Share of low ratings (1–3)")).toBe("Share of low ratings (1–3)30%-20 pp vs the previous period");
    expect(await tile("Left feedback after a purchase")).toContain("25%+15 pp");
    const tabs = screen.getByRole("navigation", { name: "Feedback sections" });
    expect(within(tabs).getByRole("link", { current: "page" }).textContent).toBe("Statistics");
  });

  it("shows numbers, changes and weekdays in Uzbek without the browser's data", async () => {
    const restore = stubChromeIntl();
    try {
      renderApp({ route: "/feedback/stats", session: ownerSession(), server: statsServer(), locale: "uz" });
      const average = await within(await block("Asosiysi")).findByText("Oʻrtacha baho");
      expect(average.parentElement!.textContent).toContain("baho4,2");
      expect(average.parentElement!.textContent).toContain("+0,7");
      expect(within(await block("Asosiysi")).getByText("70%")).toBeTruthy();
      const [weekdays] = await within(await block("Hafta kuni va kun vaqti boʻyicha")).findAllByRole("table");
      expect(rowsIn(weekdays!).map((row) => row[0])).toEqual(["dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba", "yakshanba"]);
    } finally {
      restore();
    }
  });

  it("links stars and open low ratings to the filtered list", async () => {
    renderApp({ route: "/feedback/stats", session: ownerSession(), server: statsServer() });
    const stars = await within(await block("Ratings")).findAllByRole("link");
    expect(stars.map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["5 of 57 (70%)", "/feedback?rating=5"],
      ["4 of 50 (0%)", "/feedback?rating=4"],
      ["3 of 52 (20%)", "/feedback?rating=3"],
      ["2 of 50 (0%)", "/feedback?rating=2"],
      ["1 of 51 (10%)", "/feedback?rating=1"],
    ]);
    const low = await block("Low ratings");
    expect((await within(low).findByRole("link")).getAttribute("href")).toBe("/feedback?rating=low&status=open");
    expect(within(low).getByText("Not resolved").parentElement!.textContent).toBe("Not resolved2");
  });

  it("shows the trend with gaps, reasons and the days", async () => {
    renderApp({ route: "/feedback/stats?period=7", session: ownerSession(), server: statsServer() });
    const trend = await block("Over time");
    const table = await within(trend).findByRole("table", { name: "" }).catch(() => within(trend).getAllByRole("table")[0]!);
    expect(rowsIn(table).filter((r) => r[1] !== "no data").map((r) => r[1])).toEqual(["4.2"]);
    expect(rowsIn(table)).toHaveLength(8);
    expect(trend.querySelectorAll("circle")).toHaveLength(1);
    const reasons = await block("Reasons");
    const items = (name: string) => within(within(reasons).getByRole("list", { name })).getAllByRole("listitem").map((i) => i.textContent);
    await within(reasons).findByRole("list", { name: "Praise" });
    expect(items("Praise")).toEqual(["Taste4"]);
    expect(items("Complaints")).toEqual(["Speed3", "Price1"]);
    const [weekdays, parts] = await within(await block("By day and time of day")).findAllByRole("table");
    expect(rowsIn(weekdays!)).toHaveLength(7);
    expect(rowsIn(weekdays!)[0]![0]).toBe("Monday");
    expect(rowsIn(weekdays!)).toContainEqual([expect.any(String), "4.2", "10", "30%"]);
    expect(rowsIn(parts!)).toHaveLength(4);
  });

  it("locks the breakdowns on a free plan and sends none of their queries", async () => {
    const server = statsServer();
    renderApp({ route: "/feedback/stats?location=loc_1", session: ownerSession(), server });
    for (const name of ["By location", "By cashier"]) expect(within(await block(name)).getByRole("link").getAttribute("href")).toBe("/plan");
    expect((screen.getByLabelText(/^Location/) as HTMLSelectElement).disabled).toBe(true);
    await waitFor(() => expect(queries(server).length).toBe(13));
    for (const q of queries(server)) {
      expect(has(q, "locationId")).toBe(false);
      expect(q.dimensions ?? []).not.toContain("locationId");
      expect(q.dimensions ?? []).not.toContain("staffId");
      expect(q.timeZone).toBe("Europe/Moscow");
    }
  });

  it("compares Locations and Cashiers, few ratings last", async () => {
    renderApp({ route: "/feedback/stats", session: paid(), server: statsServer() });
    const locations = await within(await block("By location")).findByRole("table");
    expect(rowsIn(locations)).toEqual([
      ["Мира, 5", "1.0", "5", "100%"],
      ["Ленина, 1", "5.0", "6", "0%"],
      ["No location", "4.0", "1 few ratings", "0%"],
    ]);
    expect(within(locations).getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/feedback?location=loc_2", "/feedback?location=loc_1"]);
    const staff = await within(await block("By cashier")).findByRole("table");
    expect(rowsIn(staff).map((r) => r[0])).toEqual(["Deleted", "Борис"]);
    expect(within(staff).getAllByRole("link")[0]!.getAttribute("href")).toBe("/feedback?staff=stf_gone");
  });

  it("keeps the period and the Location in the URL and in every query and link", async () => {
    const server = statsServer();
    const { router } = renderApp({ route: "/feedback/stats", session: paid(), server });
    await userEvent.selectOptions(await screen.findByLabelText("Period"), "90 days");
    await userEvent.selectOptions(screen.getByLabelText("Location"), "Мира, 5");
    expect(router.state.location.search).toBe("?period=90&location=loc_2");
    await waitFor(() => expect(queries(server).filter((q) => has(q, "locationId")).length).toBe(15));
    expect(queries(server).at(-1)?.filters).toContainEqual({ field: "createdAt", op: "gte", value: "-90d" });
    const stars = await within(await block("Ratings")).findAllByRole("link");
    expect(stars[0]!.getAttribute("href")).toBe("/feedback?rating=5&location=loc_2");
  });

  it("fails and retries one block alone", async () => {
    let broken = true;
    const server = statsServer((q) => (broken && q.dataset === "feedbackReasons" ? { status: 500, body: errorBody("INTERNAL") } : undefined));
    renderApp({ route: "/feedback/stats", session: ownerSession(), server });
    const reasons = await block("Reasons");
    expect(await within(reasons).findByRole("alert")).toBeTruthy();
    expect(await within(await block("Summary")).findByText("4.2")).toBeTruthy();
    const before = queries(server).length;
    broken = false;
    await userEvent.click(within(reasons).getByRole("button"));
    expect(await within(reasons).findByText("Taste")).toBeTruthy();
    expect(queries(server)).toHaveLength(before + 1);
  });

  it("shows a dash instead of zero without Feedback", async () => {
    const server = statsServer((q) => ({ body: { columns: [], rows: q.dimensions ? [] : [[0]], truncated: false } }));
    renderApp({ route: "/feedback/stats", session: paid(), server, locale: "ru" });
    const summary = await block("Главное");
    expect((await within(summary).findByText("Средняя оценка")).parentElement!.textContent).toBe("Средняя оценка—— к прошлому периоду");
    expect(within(summary).getByText("Отзывов").parentElement!.textContent).toBe("Отзывов0— к прошлому периоду");
    await waitFor(() => expect(screen.getAllByText("За этот период отзывов нет.")).toHaveLength(5));
    expect(screen.getByText("Причин пока не указали.")).toBeTruthy();
  });
});
