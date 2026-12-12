// Export (`POST /export`, docs/protocol.md «Выгрузка»): validation, row selection and CSV encoding.
// Pure: rows come in already filtered by business and filters.
import type { S } from "../store/store.ts";
import { checkFilters, columnType, compareCodePoints, compareValues, customKindOf, datasetFields, type Field, pick, type QueryError, resolveField, type Row } from "./report-query.ts";
import { isTimeZone, localParts } from "./zoned-time.ts";

type ExportInput = S["ExportInput"];
type QueryResult = S["QueryResult"];
export type Delimiter = "," | ";";

const formats: ReadonlySet<string> = new Set(["csv", "json"]);
const delimiters: ReadonlySet<string> = new Set([",", ";"]);

/** Exported columns: the listed fields, or every non-attrs field of the dataset in table order. */
function columnNames(input: ExportInput): string[] {
  return input.fields ?? Object.keys(datasetFields(input.dataset)?.fields ?? {});
}

/**
 * The first problem of an export, in the order: dataset, fields, filters,
 * order, limit, format, delimiter, timeZone. Undefined when the input is valid.
 */
export function checkExport(input: ExportInput, maxRows: number): QueryError | undefined {
  const ds = datasetFields(input.dataset);
  if (!ds) return { field: "dataset", message: "unknown dataset" };

  if (input.fields !== undefined) {
    if (input.fields.length === 0) return { field: "fields", message: "at least one field" };
    for (const [i, name] of input.fields.entries()) {
      if (!resolveField(ds, name)) return { field: `fields.${i}`, message: `unknown field ${name}` };
      if (input.fields.indexOf(name) !== i) return { field: `fields.${i}`, message: "repeated field" };
    }
  }

  const filterProblem = checkFilters(ds, input.filters ?? []);
  if (filterProblem) return filterProblem;

  const columns = new Set(columnNames(input));
  for (const [i, o] of (input.order ?? []).entries()) {
    if (!columns.has(o.field)) return { field: `order.${i}`, message: `${o.field} is not an exported column` };
  }

  if (input.limit !== undefined && (input.limit < 1 || input.limit > maxRows)) return { field: "limit", message: `limit must be 1..${maxRows}` };
  if (!formats.has(input.format)) return { field: "format", message: "csv or json" };
  if (input.delimiter !== undefined && !delimiters.has(input.delimiter)) return { field: "delimiter", message: "comma or semicolon" };
  if (input.timeZone !== undefined && !isTimeZone(input.timeZone)) return { field: "timeZone", message: "unknown time zone" };
  return undefined;
}

/** Compares two cells of one column: null last, values as in `/query`. */
function compareCells(a: unknown, b: unknown, desc: boolean): number {
  const x = a ?? null;
  const y = b ?? null;
  if (x === null && y === null) return 0;
  if (x === null) return 1;
  if (y === null) return -1;
  const c = compareValues(x, y);
  return desc ? -c : c;
}

/** Rows of a valid export (see checkExport): columns, requested order, then createdAt, id and the dataset's tie-break ascending, cut at limit. */
export function selectRows(rows: Row[], input: ExportInput, maxRows: number): QueryResult {
  const ds = datasetFields(input.dataset);
  if (!ds) throw new Error(`unknown dataset ${input.dataset}`);
  const names = columnNames(input);
  const fields = names.map((name) => ({ name, field: resolveField(ds, name) ?? ({ kind: "text" } as Field) }));
  const cell = (row: Row, f: (typeof fields)[number]): unknown => {
    const v = f.field.kind === "attrs" ? pick(row, f.field.path) : row[f.name];
    return v === undefined ? null : v;
  };

  const order = (input.order ?? []).map((o) => ({ column: fields.find((f) => f.name === o.field), desc: o.dir === "desc" }));
  const sorted = [...rows].sort((a, b) => {
    for (const o of order) {
      if (!o.column) continue;
      const c = compareCells(cell(a, o.column), cell(b, o.column), o.desc);
      if (c !== 0) return c;
    }
    const t = Date.parse(String(a["createdAt"])) - Date.parse(String(b["createdAt"]));
    if (t !== 0) return t;
    const id = compareCodePoints(String(a["id"]), String(b["id"]));
    if (id !== 0 || !ds.tieBreak) return id;
    return compareCodePoints(String(a[ds.tieBreak]), String(b[ds.tieBreak]));
  });

  const limit = Math.min(input.limit ?? maxRows, maxRows);
  return {
    columns: fields.map((f) => ({ name: f.name, type: columnType(f.field.kind) })),
    rows: sorted.slice(0, limit).map((row) => fields.map((f) => cell(row, f))),
    truncated: sorted.length > limit,
  };
}

/** A number as a plain decimal with `.` and no exponent (shortest round-trip digits). */
export function plainNumber(v: number): string {
  const s = String(v);
  const m = /^(-?)(\d+)(?:\.(\d+))?e([+-]\d+)$/.exec(s);
  if (!m) return s;
  const [, sign = "", int = "", frac = "", exp = "0"] = m;
  const digits = int + frac;
  const point = int.length + Number(exp);
  if (point <= 0) return `${sign}0.${"0".repeat(-point)}${digits}`;
  if (point >= digits.length) return `${sign}${digits}${"0".repeat(point - digits.length)}`;
  return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
}

/** `YYYY-MM-DD HH:MM:SS` of an instant in a time zone. */
function wallTime(iso: string, timeZone: string): string {
  const p = localParts(Date.parse(iso), timeZone);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${String(p.year).padStart(4, "0")}-${two(p.month)}-${two(p.day)} ${two(p.hour)}:${two(p.minute)}:${two(p.second)}`;
}

const formulaStart = /^[=+\-@\t\r]/;

/** Text of one cell before quoting. */
function cellText(value: unknown, type: QueryResult["columns"][number]["type"], timeZone: string): string {
  if (value === null || value === undefined) return "";
  if (type === "number" && typeof value === "number") return plainNumber(value);
  if (type === "boolean") return value === true ? "true" : "false";
  if (type === "time") return wallTime(String(value), timeZone);
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (typeof value !== "string" && type === "json") return text; // numbers, booleans and objects of attrs are JSON, never formulas
  return formulaStart.test(text) ? `'${text}` : text;
}

function quote(text: string, delimiter: Delimiter): string {
  const needs = text.includes(delimiter) || text.includes('"') || text.includes("\r") || text.includes("\n") || text.startsWith(" ") || text.endsWith(" ");
  return needs ? `"${text.replaceAll('"', '""')}"` : text;
}

/** CSV of an export result: BOM, header, CRLF records. */
export function toCsv(result: QueryResult, o: { delimiter: Delimiter; timeZone: string }): string {
  const record = (cells: string[]) => cells.map((c) => quote(c, o.delimiter)).join(o.delimiter) + "\r\n";
  let out = "\uFEFF" + record(result.columns.map((c) => c.name));
  for (const row of result.rows) out += record(result.columns.map((c, i) => cellText(row[i], c.type, o.timeZone)));
  return out;
}

/** File name of an export: `<dataset>.csv`, `x-<kind>.csv` for custom entities. */
export function exportFileName(dataset: string): string {
  return `${customKindOf(dataset) ?? dataset}.csv`;
}
