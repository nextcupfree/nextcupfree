// Report-language filters on entity lists (`?filter=[{"field","op","value"}]`).
import type { App } from "../app.ts";
import { textFromBase64Url, toBase64Url } from "../platform/bytes.ts";
import { invalid } from "../platform/errors.ts";
import type { S } from "../store/store.ts";

type Filter = S["QueryFilter"];
const relative = /^-(\d+)([hdwmy])$/;
const unitMs: Record<string, number> = { h: 3600_000, d: 86400_000, w: 7 * 86400_000, m: 30 * 86400_000, y: 365 * 86400_000 };

export function parseFilters(app: App, raw: string | undefined): Filter[] {
  if (raw === undefined || raw === "") return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw invalid("filter", "filter must be a JSON array");
  }
  if (!Array.isArray(parsed)) throw invalid("filter", "filter must be a JSON array");
  parsed.forEach((f, i) => app.contract.validate("QueryFilter", f, `filter.${i}`));
  return parsed as Filter[];
}

function pick(obj: unknown, path: string): unknown {
  let cur = obj;
  for (const part of path.split(".")) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

/** Relative times (`-30d`) become ISO timestamps so they compare with `createdAt`-like fields. */
function resolveValue(app: App, value: unknown): unknown {
  if (typeof value !== "string") return value;
  const m = relative.exec(value);
  if (!m) return value;
  return new Date(app.clock.now() - Number(m[1]) * (unitMs[m[2] ?? "d"] ?? 0)).toISOString();
}

function compare(a: unknown, b: unknown): number | undefined {
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "string" && typeof b === "string") return a < b ? -1 : a > b ? 1 : 0;
  return undefined;
}

function matches(app: App, item: unknown, f: Filter): boolean {
  const actual = pick(item, f.field);
  const value = resolveValue(app, f.value);
  switch (f.op) {
    case "exists":
      return (actual !== undefined) === (value === undefined ? true : value === true);
    case "eq":
      return JSON.stringify(actual) === JSON.stringify(value);
    case "neq":
      return JSON.stringify(actual) !== JSON.stringify(value);
    case "in":
      return Array.isArray(value) && value.some((v) => JSON.stringify(v) === JSON.stringify(actual));
    case "contains":
      if (typeof actual === "string" && typeof value === "string") return actual.includes(value);
      return Array.isArray(actual) && actual.some((v) => JSON.stringify(v) === JSON.stringify(value));
    default: {
      const c = compare(actual, value);
      if (c === undefined) return false;
      if (f.op === "gt") return c > 0;
      if (f.op === "gte") return c >= 0;
      if (f.op === "lt") return c < 0;
      return c <= 0;
    }
  }
}

export function applyFilters<T>(app: App, items: T[], filters: Filter[]): T[] {
  return filters.length === 0 ? items : items.filter((item) => filters.every((f) => matches(app, item, f)));
}

/** Offset cursor: opaque to clients. */
export function page<T>(items: T[], cursor: string | undefined, limit: number): { items: T[]; nextCursor?: string } {
  let offset = 0;
  if (cursor !== undefined) {
    const text = textFromBase64Url(cursor);
    if (!/^\d+$/.test(text)) throw invalid("cursor", "unknown cursor");
    offset = Number(text);
  }
  const slice = items.slice(offset, offset + limit);
  const next = offset + limit;
  return next < items.length ? { items: slice, nextCursor: toBase64Url(String(next)) } : { items: slice };
}
