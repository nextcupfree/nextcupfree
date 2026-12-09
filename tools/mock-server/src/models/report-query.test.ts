import { describe, expect, it } from "vitest";
import type { S } from "../store/store.ts";
import { checkQuery, datasetFields, runQuery, type Row } from "./report-query.ts";

type Query = S["Query"];

describe("datasetFields", () => {
  it("knows every dataset of the protocol", () => {
    expect(datasetFields("customers")?.fields).toMatchObject({ id: "id", marker: "text", pushReady: "bool", lastSeenAt: "time" });
    expect(datasetFields("customers")?.attrs).toBe(true);
    expect(datasetFields("operations")?.fields).toMatchObject({ amount: "number", kind: "text", customerId: "id" });
    expect(datasetFields("operations")?.attrs).toBe(false);
    expect(Object.keys(datasetFields("scans")?.fields ?? {})).toEqual(["id", "customerId", "registerId", "locationId", "createdAt"]);
    expect(Object.keys(datasetFields("operations")?.fields ?? {})).toEqual(["id", "kind", "customerId", "programId", "counter", "amount", "receiptAmount", "staffId", "registerId", "locationId", "createdAt"]);
    expect(datasetFields("redemptions")?.fields).toMatchObject({ registerId: "id", locationId: "id" });
    expect(datasetFields("notifications")?.fields).not.toHaveProperty("locationId");
    expect(datasetFields("customers")?.fields).not.toHaveProperty("locationId");
    expect(datasetFields("redemptions")?.fields).toMatchObject({ cost: "number", confirmedAt: "time", status: "text" });
    expect(datasetFields("notifications")?.fields).toMatchObject({ kind: "text", broadcastId: "id" });
    expect(datasetFields("entities:x-promo")).toEqual({ fields: { id: "id", createdAt: "time", updatedAt: "time" }, attrs: true });
    expect(datasetFields("entities:promo")).toBeUndefined();
  });
});

describe("checkQuery", () => {
  const cases: Array<[string, Query, string | undefined]> = [
    ["a plain count", { dataset: "customers" }, undefined],
    ["a full query", { dataset: "operations", measures: ["count", "sum:amount", "max:createdAt"], dimensions: ["kind", "createdAt"], timeGrain: "week", timeZone: "Europe/Moscow", order: [{ field: "sum:amount", dir: "desc" }, { field: "kind" }] }, undefined],
    ["attrs filters and dimensions", { dataset: "customers", dimensions: ["attrs.owner.segment"], filters: [{ field: "attrs.public.a-b_c.d", op: "exists" }] }, undefined],
    ["an unknown dataset", { dataset: "entities:promo" }, "dataset"],
    ["a sum of text", { dataset: "customers", measures: ["sum:marker"] }, "measures.0"],
    ["an avg of time", { dataset: "scans", measures: ["avg:createdAt"] }, "measures.0"],
    ["a min of an id", { dataset: "scans", measures: ["min:customerId"] }, "measures.0"],
    ["an unknown measure field", { dataset: "scans", measures: ["count", "max:amount"] }, "measures.1"],
    ["a repeated measure", { dataset: "scans", measures: ["count", "count"] }, "measures.1"],
    ["an attrs measure", { dataset: "customers", measures: ["countDistinct:attrs.owner.x"] }, "measures.0"],
    ["four dimensions", { dataset: "operations", dimensions: ["kind", "counter", "programId", "registerId"] }, "dimensions"],
    ["a repeated dimension", { dataset: "operations", dimensions: ["kind", "kind"] }, "dimensions.1"],
    ["an unknown dimension", { dataset: "scans", dimensions: ["kind"] }, "dimensions.0"],
    ["attrs on a dataset without attrs", { dataset: "scans", dimensions: ["attrs.owner.x"] }, "dimensions.0"],
    ["an unknown filter field", { dataset: "customers", filters: [{ field: "amount", op: "gt", value: 1 }] }, "filters.0"],
    ["locationId of scans", { dataset: "scans", dimensions: ["locationId"], measures: ["countDistinct:customerId"], filters: [{ field: "locationId", op: "in", value: ["loc_a"] }] }, undefined],
    ["locationId of notifications", { dataset: "notifications", dimensions: ["locationId"] }, "dimensions.0"],
    ["gt on locationId", { dataset: "operations", filters: [{ field: "locationId", op: "gt", value: "loc_a" }] }, "filters.0"],
    ["a bad attrs key", { dataset: "customers", filters: [{ field: "marker", op: "exists" }, { field: "attrs.owner.bad key", op: "exists" }] }, "filters.1"],
    ["an unknown attrs scope", { dataset: "customers", filters: [{ field: "attrs.secret.x", op: "exists" }] }, "filters.0"],
    ["gt on a bool", { dataset: "customers", filters: [{ field: "pushReady", op: "gt", value: false }] }, "filters.0"],
    ["gt on an id", { dataset: "scans", filters: [{ field: "customerId", op: "gt", value: "cus_x" }] }, "filters.0"],
    ["contains on an id", { dataset: "scans", filters: [{ field: "registerId", op: "contains", value: "reg" }] }, "filters.0"],
    ["contains on a number", { dataset: "operations", filters: [{ field: "amount", op: "contains", value: 1 }] }, "filters.0"],
    ["a time dimension without grain", { dataset: "scans", dimensions: ["createdAt"] }, "timeGrain"],
    ["a grain without a time dimension", { dataset: "scans", dimensions: ["registerId"], timeGrain: "day" }, "timeGrain"],
    ["an unknown time zone", { dataset: "scans", timeZone: "Mars/Olympus" }, "timeZone"],
    ["order by a non-column", { dataset: "scans", dimensions: ["registerId"], order: [{ field: "createdAt" }] }, "order.0"],
    ["order by the default count", { dataset: "scans", dimensions: ["registerId"], order: [{ field: "count", dir: "desc" }] }, undefined],
  ];
  it.each(cases)("%s", (_name, q, field) => {
    expect(checkQuery(q)?.field).toBe(field);
  });
});

describe("runQuery", () => {
  const ops: Row[] = [
    { id: "op_1", kind: "accrual", customerId: "cus_a", amount: 3, createdAt: "2026-12-07T10:00:00.000Z" },
    { id: "op_2", kind: "accrual", customerId: "cus_b", amount: 2, createdAt: "2026-12-08T10:00:00.000Z" },
    { id: "op_3", kind: "welcome", customerId: "cus_a", amount: 1, createdAt: "2026-12-08T11:00:00.000Z" },
    { id: "op_4", kind: "adjustment", customerId: "cus_a", amount: -1, createdAt: "2026-12-14T09:00:00.000Z", staffId: "stf_1" },
  ];

  it("counts by default and returns one row without dimensions", () => {
    expect(runQuery(ops, { dataset: "operations" }, 100)).toEqual({ columns: [{ name: "count", type: "number" }], rows: [[4]], truncated: false });
    expect(runQuery(ops, { dataset: "operations", measures: [] }, 100).rows).toEqual([[4]]);
  });

  it("returns 0 and nulls on no rows", () => {
    const r = runQuery([], { dataset: "operations", measures: ["count", "sum:amount", "avg:amount", "min:createdAt", "countDistinct:customerId"] }, 100);
    expect(r.columns.map((c) => c.type)).toEqual(["number", "number", "number", "time", "number"]);
    expect(r.rows).toEqual([[0, null, null, null, 0]]);
  });

  it("returns no rows with dimensions on no rows", () => {
    expect(runQuery([], { dataset: "operations", dimensions: ["kind"] }, 100).rows).toEqual([]);
  });

  it("groups by dimensions in ascending order and computes measures", () => {
    const r = runQuery(ops, { dataset: "operations", dimensions: ["kind"], measures: ["sum:amount", "avg:amount", "countDistinct:customerId", "min:createdAt", "max:amount"] }, 100);
    expect(r.columns).toEqual([
      { name: "kind", type: "string" },
      { name: "sum:amount", type: "number" },
      { name: "avg:amount", type: "number" },
      { name: "countDistinct:customerId", type: "number" },
      { name: "min:createdAt", type: "time" },
      { name: "max:amount", type: "number" },
    ]);
    expect(r.rows).toEqual([
      ["accrual", 5, 2.5, 2, "2026-12-07T10:00:00.000Z", 3],
      ["adjustment", -1, -1, 1, "2026-12-14T09:00:00.000Z", -1],
      ["welcome", 1, 1, 1, "2026-12-08T11:00:00.000Z", 1],
    ]);
  });

  it("buckets time dimensions in the time zone", () => {
    const r = runQuery(ops, { dataset: "operations", dimensions: ["createdAt"], timeGrain: "week", timeZone: "Europe/Moscow" }, 100);
    expect(r.columns[0]).toEqual({ name: "createdAt", type: "time" });
    expect(r.rows).toEqual([
      ["2026-12-06T21:00:00.000Z", 3],
      ["2026-12-13T21:00:00.000Z", 1],
    ]);
    expect(runQuery(ops, { dataset: "operations", dimensions: ["createdAt"], timeGrain: "day" }, 100).rows).toEqual([
      ["2026-12-07T00:00:00.000Z", 1],
      ["2026-12-08T00:00:00.000Z", 2],
      ["2026-12-14T00:00:00.000Z", 1],
    ]);
  });

  it("groups missing values as null and sorts null last in both directions", () => {
    const asc = runQuery(ops, { dataset: "operations", dimensions: ["staffId"] }, 100);
    expect(asc.rows).toEqual([
      ["stf_1", 1],
      [null, 3],
    ]);
    const desc = runQuery(ops, { dataset: "operations", dimensions: ["staffId"], order: [{ field: "staffId", dir: "desc" }] }, 100);
    expect(desc.rows).toEqual([
      ["stf_1", 1],
      [null, 3],
    ]);
  });

  it("orders by the requested columns, then by every dimension ascending", () => {
    const r = runQuery(ops, { dataset: "operations", dimensions: ["customerId"], order: [{ field: "count", dir: "desc" }] }, 100);
    expect(r.rows).toEqual([
      ["cus_a", 3],
      ["cus_b", 1],
    ]);
    const tie = runQuery(ops, { dataset: "operations", dimensions: ["customerId", "kind"], order: [{ field: "count", dir: "desc" }] }, 100);
    expect(tie.rows).toEqual([
      ["cus_a", "accrual", 1],
      ["cus_a", "adjustment", 1],
      ["cus_a", "welcome", 1],
      ["cus_b", "accrual", 1],
    ]);
  });

  it("compares text by code points", () => {
    const rows: Row[] = [{ marker: "б" }, { marker: "Z" }, { marker: "a" }, { marker: "Я" }];
    expect(runQuery(rows, { dataset: "customers", dimensions: ["marker"] }, 100).rows.map((r) => r[0])).toEqual(["Z", "a", "Я", "б"]);
  });

  it("groups attrs values as json", () => {
    const rows: Row[] = [{ attrs: { owner: { kind: "tea" } } }, { attrs: { owner: { kind: "coffee" } } }, { attrs: { owner: { kind: "coffee" } } }, { attrs: {} }];
    const r = runQuery(rows, { dataset: "entities:x-promo", dimensions: ["attrs.owner.kind"] }, 100);
    expect(r.columns[0]).toEqual({ name: "attrs.owner.kind", type: "json" });
    expect(r.rows).toEqual([
      ["coffee", 2],
      ["tea", 1],
      [null, 1],
    ]);
  });

  it("limits rows and reports truncation", () => {
    const q: Query = { dataset: "operations", dimensions: ["id"] };
    expect(runQuery(ops, { ...q, limit: 2 }, 100)).toMatchObject({ truncated: true, rows: [["op_1", 1], ["op_2", 1]] });
    expect(runQuery(ops, { ...q, limit: 4 }, 100).truncated).toBe(false);
    expect(runQuery(ops, q, 3)).toMatchObject({ truncated: true, rows: [["op_1", 1], ["op_2", 1], ["op_3", 1]] });
    expect(runQuery(ops, { ...q, limit: 50 }, 3).rows).toHaveLength(3);
  });
});
