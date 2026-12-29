import type { ReportDefinition } from "@nextcupfree/reports";
import { describe, expect, it } from "vitest";
import {
  breakdownsOf,
  conditionAtFilter,
  conditionFieldsOf,
  emptyForm,
  fromDefinition,
  measuresOf,
  mergePatchFor,
  operatorsOf,
  toDefinition,
  validate,
  viewsOf,
  type BuilderForm,
} from "./builder-model.ts";

const form = (patch: Partial<BuilderForm> = {}): BuilderForm => ({ ...emptyForm(), title: "Отчёт", ...patch });

describe("builder options", () => {
  it("offers the measures of each dataset", () => {
    expect(measuresOf("customers")).toEqual(["count"]);
    expect(measuresOf("operations")).toEqual(["count", "countDistinct:customerId", "sum:amount"]);
    expect(measuresOf("scans")).toEqual(["count", "countDistinct:customerId"]);
    expect(measuresOf("redemptions")).toEqual(["count", "countDistinct:customerId", "sum:cost"]);
    expect(measuresOf("notifications")).toEqual(["count", "countDistinct:customerId"]);
    for (const d of ["feedback", "feedbackReasons"] as const) expect(measuresOf(d)).toEqual(["count", "countDistinct:customerId", "avg:rating"]);
    expect(measuresOf("packEntries")).toEqual(["count", "countDistinct:customerId", "sum:units"]);
  });

  it("offers the categorical fields of each dataset as breakdowns", () => {
    expect(breakdownsOf("customers")).toEqual(["pushReady", "marketingConsent"]);
    expect(breakdownsOf("operations")).toEqual(["kind", "counter", "programId", "locationId", "registerId", "staffId"]);
    expect(breakdownsOf("scans")).toEqual(["locationId", "registerId"]);
    expect(breakdownsOf("redemptions")).toEqual(["status", "counter", "programId", "locationId", "registerId", "staffId"]);
    expect(breakdownsOf("notifications")).toEqual(["kind"]);
    expect(breakdownsOf("feedback")).toEqual(["rating", "locationId", "staffId"]);
    expect(breakdownsOf("feedbackReasons")).toEqual(["reason", "rating", "locationId", "staffId"]);
    expect(breakdownsOf("packEntries")).toEqual(["kind", "locationId", "registerId", "staffId"]);
  });

  it("offers condition fields with operators by kind", () => {
    const fields = conditionFieldsOf("operations");
    expect(fields.map((f) => f.name)).toEqual(["kind", "counter", "programId", "locationId", "registerId", "staffId", "amount"]);
    expect(fields.find((f) => f.name === "kind")?.values).toEqual(["accrual", "welcome", "redemption", "adjustment", "import", "expiry", "referral", "tier", "happyHour", "birthday", "survey", "partner", "offer", "bagCode"]);
    expect(operatorsOf(fields.find((f) => f.name === "kind")!)).toEqual(["eq", "neq"]);
    expect(operatorsOf(fields.find((f) => f.name === "amount")!)).toEqual(["eq", "gt", "gte", "lt", "lte"]);
    expect(operatorsOf(fields.find((f) => f.name === "counter")!)).toEqual(["eq", "neq", "contains"]);
    expect(operatorsOf(conditionFieldsOf("customers").find((f) => f.name === "pushReady")!)).toEqual(["eq"]);
    expect(conditionFieldsOf("redemptions").find((f) => f.name === "status")?.values).toEqual(["pending", "confirmed", "cancelled", "expired"]);
  });

  it("offers the views that fit the dimensions", () => {
    expect(viewsOf(form())).toEqual(["number"]);
    expect(viewsOf(form({ grain: "week" }))).toEqual(["line", "table"]);
    expect(viewsOf(form({ dataset: "scans", breakdown: "locationId" }))).toEqual(["bar", "table"]);
    expect(viewsOf(form({ dataset: "scans", breakdown: "locationId", grain: "day" }))).toEqual(["table"]);
  });
});

describe("form → definition", () => {
  it("builds a number", () => {
    expect(toDefinition(form({ dataset: "customers", period: "all" }), "builder")).toEqual({
      id: "builder",
      title: { ru: "Отчёт", en: "Отчёт" },
      query: { dataset: "customers", measures: ["count"] },
      view: { type: "number", y: "count" },
    });
  });

  it("builds a line over time with the period and conditions as filters", () => {
    const def = toDefinition(
      form({
        dataset: "operations",
        measure: "sum:amount",
        period: "90",
        grain: "week",
        view: "line",
        conditions: [
          { field: "kind", op: "eq", value: "accrual" },
          { field: "amount", op: "gt", value: "2" },
        ],
      }),
      "builder",
    );
    expect(def.query).toEqual({
      dataset: "operations",
      measures: ["sum:amount"],
      dimensions: ["createdAt"],
      timeGrain: "week",
      filters: [
        { field: "createdAt", op: "gte", value: "-90d" },
        { field: "kind", op: "eq", value: "accrual" },
        { field: "amount", op: "gt", value: 2 },
      ],
    });
    expect(def.view).toEqual({ type: "line", x: "createdAt", y: "sum:amount" });
  });

  it("builds a bar by a category and a table by time and category", () => {
    const bar = toDefinition(form({ dataset: "scans", measure: "countDistinct:customerId", breakdown: "locationId", view: "bar" }), "builder");
    expect(bar.query).toEqual({
      dataset: "scans",
      measures: ["countDistinct:customerId"],
      dimensions: ["locationId"],
      filters: [{ field: "createdAt", op: "gte", value: "-30d" }],
    });
    expect(bar.view).toEqual({ type: "bar", x: "locationId", y: "countDistinct:customerId" });
    const table = toDefinition(
      form({ dataset: "customers", breakdown: "pushReady", grain: "month", view: "table", conditions: [{ field: "marketingConsent", op: "eq", value: "true" }] }),
      "builder",
    );
    expect(table.query.dimensions).toEqual(["createdAt", "pushReady"]);
    expect(table.query.timeGrain).toBe("month");
    expect(table.query.filters?.[1]).toEqual({ field: "marketingConsent", op: "eq", value: true });
    expect(table.view).toEqual({ type: "table", x: "createdAt", y: "count" });
  });

  it("shows average ratings as ratings", () => {
    const line = toDefinition(form({ dataset: "feedback", measure: "avg:rating", grain: "week", view: "line", conditions: [{ field: "rating", op: "lte", value: "3" }] }), "builder");
    expect(line.view).toEqual({ type: "line", x: "createdAt", y: "avg:rating", format: "rating" });
    expect(line.query.filters?.[1]).toEqual({ field: "rating", op: "lte", value: 3 });
  });

  it("maps a filter index of the server back to its condition", () => {
    const withPeriod = form({ conditions: [{ field: "kind", op: "eq", value: "accrual" }] });
    expect(conditionAtFilter(withPeriod, "filters.1")).toBe(0);
    expect(conditionAtFilter(withPeriod, "filters.0")).toBeUndefined();
    expect(conditionAtFilter({ ...withPeriod, period: "all" }, "filters.0")).toBe(0);
    expect(conditionAtFilter(withPeriod, "dataset")).toBeUndefined();
  });
});

describe("definition → form", () => {
  it("round-trips every form the builder makes", () => {
    const forms = [
      form({ dataset: "customers", period: "all" }),
      form({ dataset: "operations", measure: "sum:amount", period: "365", grain: "day", view: "table", conditions: [{ field: "staffId", op: "neq", value: "stf_1" }] }),
      form({ dataset: "redemptions", breakdown: "status", view: "bar", period: "7" }),
      form({ dataset: "feedback", measure: "avg:rating", breakdown: "staffId", view: "bar" }),
      form({ dataset: "feedbackReasons", breakdown: "reason", view: "bar", conditions: [{ field: "rating", op: "lte", value: "3" }] }),
      form({ dataset: "notifications", breakdown: "kind", grain: "week", view: "table", conditions: [{ field: "kind", op: "eq", value: "broadcast" }] }),
    ];
    for (const f of forms) expect(fromDefinition(toDefinition(f, "builder"))).toEqual(f);
  });

  it("reads the paid breakdowns of Statistics", () => {
    const def: ReportDefinition = {
      id: "stamps-by-cashier",
      title: { ru: "Отметки по кассирам", en: "Stamps by cashier" },
      query: {
        dataset: "operations",
        measures: ["sum:amount"],
        dimensions: ["staffId"],
        filters: [
          { field: "createdAt", op: "gte", value: "-30d" },
          { field: "kind", op: "eq", value: "accrual" },
        ],
      },
      view: { type: "bar", x: "staffId", y: "sum:amount" },
    };
    expect(fromDefinition(def)).toMatchObject({ dataset: "operations", breakdown: "staffId", period: "30", conditions: [{ field: "kind", op: "eq", value: "accrual" }] });
  });

  it("refuses what the builder cannot show", () => {
    const base = toDefinition(form({ dataset: "scans", breakdown: "locationId", view: "bar" }), "builder");
    const cases: ReportDefinition[] = [
      { ...base, query: { ...base.query, dataset: "entities:x-note" } },
      { ...base, query: { ...base.query, measures: ["count", "countDistinct:customerId"] } },
      { ...base, query: { ...base.query, measures: ["avg:amount"] } },
      { ...base, query: { ...base.query, dimensions: ["customerId"] } },
      { ...base, query: { ...base.query, dimensions: ["locationId", "registerId"] } },
      { ...base, query: { ...base.query, filters: [{ field: "createdAt", op: "gte", value: "-14d" }] } },
      { ...base, query: { ...base.query, filters: [{ field: "customerId", op: "in", value: ["cus_1"] }] } },
      { ...base, query: { ...base.query, order: [{ field: "count", dir: "desc" }] } },
      { ...base, view: { type: "line", x: "locationId", y: "count" } },
      { ...base, view: { type: "ratio" } },
    ];
    for (const def of cases) expect(fromDefinition(def), JSON.stringify(def.query) + def.view.type).toBeUndefined();
  });
});

describe("validate", () => {
  it("needs a title of 1–80 characters", () => {
    expect(validate(form({ title: " " })).title).toBe("titleRequired");
    expect(validate(form({ title: "x".repeat(81) })).title).toBe("titleTooLong");
    expect(validate(form({ title: "x".repeat(80) }))).toEqual({});
  });

  it("allows at most 5 conditions, each with a value", () => {
    const one = { field: "kind", op: "eq" as const, value: "accrual" };
    expect(validate(form({ dataset: "operations", conditions: Array.from({ length: 6 }, () => one) })).conditions).toBe("tooManyConditions");
    expect(validate(form({ dataset: "operations", conditions: [one, { field: "amount", op: "gt", value: "" }] }))["conditions.1"]).toBe("valueRequired");
    expect(validate(form({ dataset: "operations", conditions: [{ field: "amount", op: "gt", value: "x" }] }))["conditions.0"]).toBe("valueRequired");
  });

  it("needs a view that fits the dimensions", () => {
    expect(validate(form({ dataset: "scans", breakdown: "locationId", grain: "day", view: "bar" })).view).toBe("tableRequired");
    expect(validate(form({ grain: "day", view: "number" })).view).toBe("viewMismatch");
  });
});

describe("mergePatchFor", () => {
  it("sets removed keys to null, replaces arrays and leaves unchanged keys out", () => {
    const previous = { title: "A", report: { v: 1, query: { dataset: "scans", dimensions: ["locationId"], timeGrain: "day" }, view: { type: "bar", x: "locationId" } } };
    const next = { title: "A", report: { v: 1, query: { dataset: "scans", dimensions: ["registerId"] }, view: { type: "bar", x: "registerId" } } };
    expect(mergePatchFor(previous, next)).toEqual({ report: { query: { dimensions: ["registerId"], timeGrain: null }, view: { x: "registerId" } } });
    expect(mergePatchFor(previous, previous)).toEqual({});
    expect(mergePatchFor({ a: { b: 1 } }, { a: 2 })).toEqual({ a: 2 });
    expect(mergePatchFor(undefined, { a: 1 })).toEqual({ a: 1 });
  });
});
