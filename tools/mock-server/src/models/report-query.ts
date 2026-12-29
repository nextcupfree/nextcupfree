// Report query language: datasets, validation, grouping, measures, order and limit
// (docs/protocol.md, «Язык отчётов»). Pure: rows come in already filtered by business and filters.
import type { S } from "../store/store.ts";
import { isTimeZone, startOf, type TimeGrain } from "./zoned-time.ts";

type Query = S["Query"];
type QueryResult = S["QueryResult"];
type ColumnType = QueryResult["columns"][number]["type"];

export type FieldKind = "id" | "text" | "number" | "bool" | "time";
/** `tieBreak`: the field that orders exported rows sharing `createdAt` and `id`. */
export type Dataset = { fields: Record<string, FieldKind>; attrs: boolean; tieBreak?: string };
/** One row of a dataset: fields by name, times as ISO strings, `attrs` as `{ scope: {...} }`. */
export type Row = Record<string, unknown>;
export type QueryError = { field: string; message: string };

export const maxDimensions = 3;
/** Default and maximum `limit` (`limits.queryMaxRows` of `/meta`). */
export const queryMaxRows = 10000;

const datasets: Record<string, Dataset> = {
  customers: {
    fields: { id: "id", marker: "text", pushReady: "bool", marketingConsent: "bool", lastSeenAt: "time", createdAt: "time" },
    attrs: true,
  },
  operations: {
    fields: { id: "id", kind: "text", customerId: "id", programId: "id", counter: "text", amount: "number", receiptAmount: "number", staffId: "id", registerId: "id", locationId: "id", createdAt: "time" },
    attrs: false,
  },
  scans: { fields: { id: "id", customerId: "id", registerId: "id", locationId: "id", createdAt: "time" }, attrs: false },
  redemptions: {
    fields: {
      id: "id",
      customerId: "id",
      programId: "id",
      kind: "text",
      rewardId: "text",
      counter: "text",
      status: "text",
      cost: "number",
      receiptAmount: "number",
      staffId: "id",
      registerId: "id",
      locationId: "id",
      requestedAt: "time",
      expiresAt: "time",
      confirmedAt: "time",
      createdAt: "time",
    },
    attrs: false,
  },
  notifications: { fields: { id: "id", kind: "text", customerId: "id", broadcastId: "id", createdAt: "time" }, attrs: false },
  feedback: {
    fields: { id: "id", customerId: "id", locationId: "id", staffId: "id", rating: "number", text: "text", readAt: "time", resolvedAt: "time", createdAt: "time" },
    attrs: false,
  },
  packEntries: {
    fields: {
      id: "id", packId: "id", packTypeId: "id", customerId: "id", kind: "text", units: "number", amount: "number",
      staffId: "id", registerId: "id", locationId: "id", createdAt: "time",
    },
    attrs: false,
  },
  feedbackReasons: {
    fields: { id: "id", customerId: "id", locationId: "id", staffId: "id", reason: "text", rating: "number", createdAt: "time" },
    attrs: false,
    tieBreak: "reason",
  },
};
const customDataset: Dataset = { fields: { id: "id", createdAt: "time", updatedAt: "time" }, attrs: true };
const customKind = /^entities:(x-[a-z][a-z0-9-]{0,31})$/;
const attrsPath = /^attrs\.(client|staff|owner|public)((\.[A-Za-z0-9_-]{1,64})+)$/;
const measurePattern = /^(count|countDistinct|sum|avg|min|max)(?::(.+))?$/;

/** Fields of a dataset; undefined for an unknown dataset. */
export function datasetFields(dataset: string): Dataset | undefined {
  if (customKind.test(dataset)) return customDataset;
  return datasets[dataset];
}

/** The `x-*` kind of an `entities:x-*` dataset. */
export function customKindOf(dataset: string): string | undefined {
  return customKind.exec(dataset)?.[1];
}

export type Field = { kind: FieldKind } | { kind: "attrs"; path: string[] };

/** A field of a dataset (plain or `attrs.<scope>.<path>`); undefined when the dataset has no such field. */
export function resolveField(ds: Dataset, name: string): Field | undefined {
  const kind = ds.fields[name];
  if (kind) return { kind };
  if (!ds.attrs) return undefined;
  const m = attrsPath.exec(name);
  if (!m) return undefined;
  return { kind: "attrs", path: [m[1] ?? "", ...(m[2] ?? "").slice(1).split(".")] };
}

type Measure = { name: string; fn: "count" | "countDistinct" | "sum" | "avg" | "min" | "max"; field?: string; kind?: FieldKind };

function parseMeasure(ds: Dataset, name: string): Measure | string {
  const m = measurePattern.exec(name);
  const fn = m?.[1] as Measure["fn"] | undefined;
  if (!fn) return "unknown measure";
  if (fn === "count") return m?.[2] === undefined ? { name, fn } : "count takes no field";
  const field = m?.[2];
  if (field === undefined) return `${fn} needs a field`;
  const kind = ds.fields[field];
  if (!kind) return `unknown field ${field} (attrs cannot be measured)`;
  if ((fn === "sum" || fn === "avg") && kind !== "number") return `${fn} needs a number field`;
  if ((fn === "min" || fn === "max") && kind !== "number" && kind !== "time") return `${fn} needs a number or time field`;
  return { name, fn, field, kind };
}

const opsByKind: Record<FieldKind | "attrs", ReadonlySet<string>> = {
  id: new Set(["eq", "neq", "in", "exists"]),
  text: new Set(["eq", "neq", "gt", "gte", "lt", "lte", "in", "contains", "exists"]),
  number: new Set(["eq", "neq", "gt", "gte", "lt", "lte", "in", "exists"]),
  time: new Set(["eq", "neq", "gt", "gte", "lt", "lte", "in", "exists"]),
  bool: new Set(["eq", "neq", "in", "exists"]),
  attrs: new Set(["eq", "neq", "gt", "gte", "lt", "lte", "in", "contains", "exists"]),
};

function measuresOf(q: Query): string[] {
  return q.measures && q.measures.length > 0 ? q.measures : ["count"];
}

/** The first unknown field or operator of filters (`filters.<i>`); shared with `/export`. */
export function checkFilters(ds: Dataset, filters: Query["filters"] & object): QueryError | undefined {
  for (const [i, filter] of filters.entries()) {
    const f = resolveField(ds, filter.field);
    if (!f) return { field: `filters.${i}`, message: `unknown field ${filter.field}` };
    if (!opsByKind[f.kind].has(filter.op)) return { field: `filters.${i}`, message: `${filter.op} does not apply to ${filter.field}` };
  }
  return undefined;
}

/**
 * The first problem of a query, in the order: dataset, measures, dimensions,
 * filters, timeGrain, timeZone, order. Undefined when the query is valid.
 */
export function checkQuery(q: Query): QueryError | undefined {
  const ds = datasetFields(q.dataset);
  if (!ds) return { field: "dataset", message: "unknown dataset" };

  const measures = measuresOf(q);
  for (const [i, name] of measures.entries()) {
    const m = parseMeasure(ds, name);
    if (typeof m === "string") return { field: `measures.${i}`, message: m };
    if (measures.indexOf(name) !== i) return { field: `measures.${i}`, message: "repeated measure" };
  }

  const dimensions = q.dimensions ?? [];
  if (dimensions.length > maxDimensions) return { field: "dimensions", message: `at most ${maxDimensions} dimensions` };
  let timeDimension = false;
  for (const [i, name] of dimensions.entries()) {
    const f = resolveField(ds, name);
    if (!f) return { field: `dimensions.${i}`, message: `unknown field ${name}` };
    if (dimensions.indexOf(name) !== i) return { field: `dimensions.${i}`, message: "repeated dimension" };
    if (f.kind === "time") timeDimension = true;
  }

  const filterProblem = checkFilters(ds, q.filters ?? []);
  if (filterProblem) return filterProblem;

  if (timeDimension && q.timeGrain === undefined) return { field: "timeGrain", message: "a time dimension needs timeGrain" };
  if (!timeDimension && q.timeGrain !== undefined) return { field: "timeGrain", message: "timeGrain needs a time dimension" };
  if (q.timeZone !== undefined && !isTimeZone(q.timeZone)) return { field: "timeZone", message: "unknown time zone" };

  const columns = new Set([...dimensions, ...measures]);
  for (const [i, o] of (q.order ?? []).entries()) {
    if (!columns.has(o.field)) return { field: `order.${i}`, message: `${o.field} is not a column of the result` };
  }
  return undefined;
}

/** The value at an attrs path of a row; undefined when missing. */
export function pick(row: Row, path: string[]): unknown {
  let cur: unknown = row["attrs"];
  for (const part of path) {
    if (cur === null || typeof cur !== "object" || Array.isArray(cur)) return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

export function columnType(kind: FieldKind | "attrs"): ColumnType {
  switch (kind) {
    case "id":
    case "text":
      return "string";
    case "number":
      return "number";
    case "bool":
      return "boolean";
    case "time":
      return "time";
    case "attrs":
      return "json";
  }
}

export function compareCodePoints(a: string, b: string): number {
  const x = [...a];
  const y = [...b];
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    const d = (x[i]?.codePointAt(0) ?? 0) - (y[i]?.codePointAt(0) ?? 0);
    if (d !== 0) return d;
  }
  return x.length - y.length;
}

/** Order of JSON types of attrs values: null < string < number < boolean < array < object. */
function jsonRank(v: unknown): number {
  if (v === null) return 0;
  if (typeof v === "string") return 1;
  if (typeof v === "number") return 2;
  if (typeof v === "boolean") return 3;
  if (Array.isArray(v)) return 4;
  return 5;
}

/** Compares two non-missing values. */
export function compareValues(a: unknown, b: unknown): number {
  const ra = jsonRank(a);
  const rb = jsonRank(b);
  if (ra !== rb) return ra - rb;
  if (typeof a === "string" && typeof b === "string") return compareCodePoints(a, b);
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "boolean" && typeof b === "boolean") return Number(a) - Number(b);
  return compareCodePoints(JSON.stringify(a), JSON.stringify(b));
}

function computeMeasure(m: Measure, rows: Row[]): unknown {
  if (m.fn === "count") return rows.length;
  const values = rows.map((r) => r[m.field ?? ""]).filter((v) => v !== undefined && v !== null);
  switch (m.fn) {
    case "countDistinct":
      return new Set(values.map((v) => JSON.stringify(v))).size;
    case "sum":
      return values.length === 0 ? null : (values as number[]).reduce((a, b) => a + b, 0);
    case "avg":
      return values.length === 0 ? null : (values as number[]).reduce((a, b) => a + b, 0) / values.length;
    case "min":
    case "max": {
      if (values.length === 0) return null;
      const sign = m.fn === "min" ? 1 : -1;
      const ms = (v: unknown) => (m.kind === "time" ? Date.parse(String(v)) : Number(v));
      return values.reduce((best, v) => (sign * (ms(v) - ms(best)) < 0 ? v : best));
    }
  }
}

/** Runs a valid query (see checkQuery) over rows that already passed its filters. */
export function runQuery(rows: Row[], q: Query, maxRows: number): QueryResult {
  const ds = datasetFields(q.dataset);
  if (!ds) throw new Error(`unknown dataset ${q.dataset}`);
  const dimensions = (q.dimensions ?? []).map((name) => ({ name, field: resolveField(ds, name) ?? { kind: "text" as const } }));
  const measures = measuresOf(q).map((name) => parseMeasure(ds, name) as Measure);
  const timeZone = q.timeZone ?? "UTC";
  const grain = q.timeGrain as TimeGrain | undefined;

  const valueOf = (row: Row, d: (typeof dimensions)[number]): unknown => {
    const f = d.field;
    const v = f.kind === "attrs" ? pick(row, f.path) : row[d.name];
    if (v === undefined || v === null) return null;
    if (f.kind === "time" && grain) return new Date(startOf(Date.parse(String(v)), grain, timeZone)).toISOString();
    return v;
  };

  const groups = new Map<string, { key: unknown[]; rows: Row[] }>();
  if (dimensions.length === 0) groups.set(JSON.stringify([]), { key: [], rows: [] });
  for (const row of rows) {
    const key = dimensions.map((d) => valueOf(row, d));
    const id = JSON.stringify(key);
    let g = groups.get(id);
    if (!g) {
      g = { key, rows: [] };
      groups.set(id, g);
    }
    g.rows.push(row);
  }

  const names = [...dimensions.map((d) => d.name), ...measures.map((m) => m.name)];
  const result = [...groups.values()].map((g) => [...g.key, ...measures.map((m) => computeMeasure(m, g.rows))]);

  const order = [
    ...(q.order ?? []).map((o) => ({ index: names.indexOf(o.field), desc: o.dir === "desc" })),
    ...dimensions.map((_, index) => ({ index, desc: false })),
  ];
  result.sort((a, b) => {
    for (const o of order) {
      const x = a[o.index] ?? null;
      const y = b[o.index] ?? null;
      if (x === null && y === null) continue;
      if (x === null) return 1; // null last in both directions
      if (y === null) return -1;
      const c = compareValues(x, y);
      if (c !== 0) return o.desc ? -c : c;
    }
    return 0;
  });

  const limit = Math.min(q.limit ?? maxRows, maxRows);
  const columns = [
    ...dimensions.map((d) => ({ name: d.name, type: columnType(d.field.kind) })),
    ...measures.map((m) => ({ name: m.name, type: m.fn === "min" || m.fn === "max" ? columnType(m.kind ?? "number") : ("number" as ColumnType) })),
  ];
  return { columns, rows: result.slice(0, limit), truncated: result.length > limit };
}
