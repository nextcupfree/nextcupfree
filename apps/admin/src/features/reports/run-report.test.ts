import type { ReportDefinition } from "@nextcupfree/reports";
import { describe, expect, it } from "vitest";
import { errorBody, fakeServer, type ServerCall } from "../../test-utils.tsx";
import { runReport } from "./run-report.ts";

const title = { ru: "Отчёт", en: "Report" };

function def(overrides: Partial<ReportDefinition>): ReportDefinition {
  return { id: "r", title, query: { dataset: "customers" }, view: { type: "number" }, ...overrides };
}

const opts = { timeZone: "Europe/Moscow", features: [] as string[] };

describe("runReport", () => {
  it("runs the query in the time zone and returns its result", async () => {
    const server = fakeServer({
      "POST /query": () => ({ body: { columns: [{ name: "count", type: "number" }], rows: [[3]], truncated: false } }),
    });
    const out = await runReport(server.client, def({ query: { dataset: "customers", filters: [{ field: "pushReady", op: "eq", value: true }] } }), opts);
    expect(out).toEqual({ state: "ready", data: { columns: [{ name: "count", type: "number" }], rows: [[3]], truncated: false } });
    expect(server.find("POST /query")[0]?.body).toEqual({
      dataset: "customers",
      filters: [{ field: "pushReady", op: "eq", value: true }],
      timeZone: "Europe/Moscow",
    });
  });

  it("divides the first measures of a ratio", async () => {
    const server = fakeServer({
      "POST /query": (call: ServerCall) => {
        const filters = (call.body as { filters?: unknown[] }).filters ?? [];
        return { body: { columns: [{ name: "count", type: "number" }], rows: [[filters.length === 2 ? 1 : 4]], truncated: false } };
      },
    });
    const ratio = def({
      view: { type: "ratio" },
      query: {
        dataset: "customers",
        filters: [
          { field: "createdAt", op: "lte", value: "-7d" },
          { field: "lastSeenAt", op: "gte", value: "-7d" },
        ],
      },
      denominator: { dataset: "customers", filters: [{ field: "createdAt", op: "lte", value: "-7d" }] },
    });
    expect(await runReport(server.client, ratio, opts)).toEqual({ state: "ratio", value: 0.25, numerator: 1, denominator: 4 });
    expect(server.find("POST /query")).toHaveLength(2);
    expect(server.find("POST /query").every((c) => (c.body as { timeZone?: string }).timeZone === "Europe/Moscow")).toBe(true);
  });

  it("has no ratio over an empty denominator", async () => {
    const server = fakeServer({ "POST /query": () => ({ body: { columns: [{ name: "count", type: "number" }], rows: [[0]], truncated: false } }) });
    const ratio = def({ view: { type: "ratio" }, denominator: { dataset: "customers" } });
    expect(await runReport(server.client, ratio, opts)).toEqual({ state: "ratio", value: null, numerator: 0, denominator: 0 });
  });

  it("folds day buckets into days of the week in the time zone", async () => {
    const server = fakeServer({
      "POST /query": () => ({
        body: {
          columns: [
            { name: "createdAt", type: "time" },
            { name: "count", type: "number" },
          ],
          rows: [
            ["2026-12-06T21:00:00Z", 2], // Monday 7 December in Moscow
            ["2026-12-07T21:00:00Z", 1], // Tuesday
            ["2026-12-13T21:00:00Z", 5], // Monday 14 December
            ["2026-12-12T21:00:00.000+00:00", 4], // Sunday 13 December
          ],
          truncated: false,
        },
      }),
    });
    const busiest = def({
      view: { type: "bar", x: "createdAt", y: "count", fold: "weekday" },
      query: { dataset: "scans", dimensions: ["createdAt"], timeGrain: "day" },
    });
    expect(await runReport(server.client, busiest, opts)).toEqual({
      state: "ready",
      data: {
        columns: [
          { name: "createdAt", type: "weekday" },
          { name: "count", type: "number" },
        ],
        rows: [
          [1, 7],
          [2, 1],
          [3, 0],
          [4, 0],
          [5, 0],
          [6, 0],
          [7, 4],
        ],
        truncated: false,
      },
    });
  });

  it("locks a report whose plan feature is missing and runs nothing", async () => {
    const server = fakeServer();
    expect(await runReport(server.client, def({ requiresFeature: "reports.builder" }), opts)).toEqual({ state: "locked" });
    expect(server.find("POST /query")).toHaveLength(0);
    const unlocked = fakeServer({ "POST /query": () => ({ body: { columns: [{ name: "count", type: "number" }], rows: [[1]], truncated: false } }) });
    const out = await runReport(unlocked.client, def({ requiresFeature: "reports.builder" }), { ...opts, features: ["reports.builder"] });
    expect(out.state).toBe("ready");
  });

  it("passes server errors through", async () => {
    const server = fakeServer({ "POST /query": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "query" }) }) });
    await expect(runReport(server.client, def({}), opts)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });
});
