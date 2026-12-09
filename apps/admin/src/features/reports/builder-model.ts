// The report builder form as plain data: options per dataset, form ↔ report definition, checks, merge patches.
import type { ReportDefinition, ReportView } from "@nextcupfree/reports";
import type { Query, QueryFilter } from "../../shared/types.ts";
import { datasetFields, datasetMeasures, isDataset, type Dataset, type FieldSpec } from "./fields.ts";

export const periods = ["7", "30", "90", "365", "all"] as const;
export type Period = (typeof periods)[number];
export const grains = ["day", "week", "month"] as const;
export type Grain = (typeof grains)[number];
export const viewTypes = ["number", "line", "bar", "table"] as const;
export type ViewType = (typeof viewTypes)[number];
export type Operator = QueryFilter["op"];

/** One condition; `value` is the text of the control, converted by the field kind. */
export type Condition = { field: string; op: Operator; value: string };

export type BuilderForm = {
  title: string;
  dataset: Dataset;
  measure: string;
  period: Period;
  /** Time dimension on `createdAt`; "" = none. */
  grain: Grain | "";
  /** Categorical dimension; "" = none. */
  breakdown: string;
  conditions: Condition[];
  view: ViewType;
};

export const titleMax = 80;
export const conditionsMax = 5;

export type BuilderErrorCode = "titleRequired" | "titleTooLong" | "tooManyConditions" | "valueRequired" | "fieldInvalid" | "measureInvalid" | "tableRequired" | "viewMismatch";
/** Errors by form part: `title`, `measure`, `breakdown`, `conditions`, `conditions.<i>`, `view`. */
export type BuilderErrors = Partial<Record<string, BuilderErrorCode>>;

export function emptyForm(): BuilderForm {
  return { title: "", dataset: "scans", measure: "count", period: "30", grain: "", breakdown: "", conditions: [], view: "number" };
}

export function measuresOf(dataset: Dataset): readonly string[] {
  return datasetMeasures[dataset];
}

export function breakdownsOf(dataset: Dataset): string[] {
  return datasetFields[dataset].filter((f) => f.breakdown).map((f) => f.name);
}

export function conditionFieldsOf(dataset: Dataset): readonly FieldSpec[] {
  return datasetFields[dataset];
}

export function fieldOf(dataset: Dataset, name: string): FieldSpec | undefined {
  return datasetFields[dataset].find((f) => f.name === name);
}

export function operatorsOf(field: FieldSpec): Operator[] {
  switch (field.kind) {
    case "boolean":
      return ["eq"];
    case "number":
      return ["eq", "gt", "gte", "lt", "lte"];
    case "text":
      return ["eq", "neq", "contains"];
    default:
      return ["eq", "neq"];
  }
}

/** Views that fit the dimensions: none → number, time → line, category → bar, both → table only. */
export function viewsOf(form: Pick<BuilderForm, "grain" | "breakdown">): ViewType[] {
  if (form.grain && form.breakdown) return ["table"];
  if (form.grain) return ["line", "table"];
  if (form.breakdown) return ["bar", "table"];
  return ["number"];
}

/** A new condition on the first field of the dataset. */
export function newCondition(dataset: Dataset): Condition {
  const field = datasetFields[dataset][0]!;
  return { field: field.name, op: operatorsOf(field)[0]!, value: defaultValue(field) };
}

/** The control value a condition starts with: the first choice of a list, else empty. */
export function defaultValue(field: FieldSpec): string {
  if (field.kind === "enum") return field.values?.[0] ?? "";
  if (field.kind === "boolean") return "true";
  return "";
}

/**
 * The form after a change: measure, breakdown and conditions that the new dataset lacks are
 * dropped, and the view moves to the first one that fits the dimensions.
 */
export function normalize(form: BuilderForm): BuilderForm {
  const measures = measuresOf(form.dataset);
  const measure = measures.includes(form.measure) ? form.measure : measures[0]!;
  const breakdown = breakdownsOf(form.dataset).includes(form.breakdown) ? form.breakdown : "";
  const conditions = form.conditions.filter((c) => fieldOf(form.dataset, c.field));
  const views = viewsOf({ grain: form.grain, breakdown });
  const view = views.includes(form.view) ? form.view : views[0]!;
  return { ...form, measure, breakdown, conditions, view };
}

function validValue(field: FieldSpec, value: string): boolean {
  if (value.trim() === "") return false;
  switch (field.kind) {
    case "number":
      return Number.isFinite(Number(value));
    case "boolean":
      return value === "true" || value === "false";
    case "enum":
      return field.values?.includes(value) ?? false;
    default:
      return true;
  }
}

function filterValue(field: FieldSpec | undefined, value: string): unknown {
  if (field?.kind === "number") return Number(value);
  if (field?.kind === "boolean") return value === "true";
  return field?.kind === "text" ? value.trim() : value;
}

export function validate(form: BuilderForm): BuilderErrors {
  const errors: BuilderErrors = {};
  const title = form.title.trim();
  if (title === "") errors["title"] = "titleRequired";
  else if (title.length > titleMax) errors["title"] = "titleTooLong";
  if (!measuresOf(form.dataset).includes(form.measure)) errors["measure"] = "measureInvalid";
  if (form.breakdown && !breakdownsOf(form.dataset).includes(form.breakdown)) errors["breakdown"] = "fieldInvalid";
  if (form.conditions.length > conditionsMax) errors["conditions"] = "tooManyConditions";
  form.conditions.forEach((c, i) => {
    const field = fieldOf(form.dataset, c.field);
    if (!field || !operatorsOf(field).includes(c.op)) errors[`conditions.${i}`] = "fieldInvalid";
    else if (!validValue(field, c.value)) errors[`conditions.${i}`] = "valueRequired";
  });
  if (!viewsOf(form).includes(form.view)) errors["view"] = form.grain && form.breakdown ? "tableRequired" : "viewMismatch";
  return errors;
}

/** The report the form describes; `id` names it (a Saved report's entity id, or a placeholder). */
export function toDefinition(form: BuilderForm, id: string): ReportDefinition {
  const dimensions = [...(form.grain ? ["createdAt"] : []), ...(form.breakdown ? [form.breakdown] : [])];
  const filters: QueryFilter[] = [
    ...(form.period === "all" ? [] : [{ field: "createdAt", op: "gte" as const, value: `-${form.period}d` }]),
    ...form.conditions.map((c) => ({ field: c.field, op: c.op, value: filterValue(fieldOf(form.dataset, c.field), c.value) })),
  ];
  const query: Query = {
    dataset: form.dataset,
    measures: [form.measure],
    ...(dimensions.length > 0 ? { dimensions } : {}),
    ...(form.grain ? { timeGrain: form.grain } : {}),
    ...(filters.length > 0 ? { filters } : {}),
  };
  const view: ReportView = { type: form.view, ...(dimensions[0] ? { x: dimensions[0] } : {}), y: form.measure };
  const title = form.title.trim();
  return { id, title: { ru: title, en: title }, query, view };
}

/** The server's `details.field` of a refused query as a condition index, if it names one. */
export function conditionAtFilter(form: BuilderForm, field: string | undefined): number | undefined {
  const match = /^filters\.(\d+)$/.exec(field ?? "");
  if (!match) return undefined;
  const index = Number(match[1]) - (form.period === "all" ? 0 : 1);
  return index >= 0 && index < form.conditions.length ? index : undefined;
}

const queryKeys = new Set(["dataset", "measures", "dimensions", "timeGrain", "filters"]);
const relativeDays = /^-(\d+)d$/;

function isGrain(value: unknown): value is Grain {
  return typeof value === "string" && (grains as readonly string[]).includes(value);
}

function conditionOf(dataset: Dataset, filter: QueryFilter): Condition | undefined {
  const field = fieldOf(dataset, filter.field);
  if (!field || !operatorsOf(field).includes(filter.op)) return undefined;
  const v = filter.value;
  const fits = field.kind === "number" ? typeof v === "number" : field.kind === "boolean" ? typeof v === "boolean" : typeof v === "string";
  return fits ? { field: field.name, op: filter.op, value: String(v) } : undefined;
}

/** The form of a definition, or `undefined` when the builder cannot represent it. */
export function fromDefinition(def: ReportDefinition): BuilderForm | undefined {
  const q = def.query;
  if (!isDataset(q.dataset) || Object.keys(q).some((k) => !queryKeys.has(k))) return undefined;
  const dataset = q.dataset;

  const measures = q.measures && q.measures.length > 0 ? q.measures : ["count"];
  const measure = measures[0]!;
  if (measures.length !== 1 || !measuresOf(dataset).includes(measure)) return undefined;

  const dims = q.dimensions ?? [];
  const hasTime = dims[0] === "createdAt";
  const rest = hasTime ? dims.slice(1) : dims;
  if (rest.length > 1 || rest.includes("createdAt")) return undefined;
  const breakdown = rest[0] ?? "";
  if (breakdown && !breakdownsOf(dataset).includes(breakdown)) return undefined;
  if (hasTime !== isGrain(q.timeGrain) || (q.timeGrain !== undefined && !hasTime)) return undefined;
  const grain = hasTime && isGrain(q.timeGrain) ? q.timeGrain : "";

  let period: Period = "all";
  const conditions: Condition[] = [];
  for (const f of q.filters ?? []) {
    if (f.field === "createdAt") {
      const days = f.op === "gte" && typeof f.value === "string" ? relativeDays.exec(f.value)?.[1] : undefined;
      if (period !== "all" || !days || !(periods as readonly string[]).includes(days)) return undefined;
      period = days as Period;
      continue;
    }
    const condition = conditionOf(dataset, f);
    if (!condition) return undefined;
    conditions.push(condition);
  }

  const v = def.view;
  if (!(viewTypes as readonly string[]).includes(v.type) || v.series !== undefined || v.fold !== undefined) return undefined;
  const view = v.type as ViewType;
  if (!viewsOf({ grain, breakdown }).includes(view) || v.x !== (dims[0] ?? undefined) || (v.y !== undefined && v.y !== measure)) return undefined;

  return { title: def.title.ru, dataset, measure, period, grain, breakdown, conditions, view };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sameJson(a: unknown, b: unknown): boolean {
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((k) => sameJson(a[k], b[k]));
  }
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameJson(x, b[i]));
  return a === b;
}

/**
 * The JSON Merge Patch (RFC 7396) that turns `previous` into `next`: removed keys become `null`,
 * nested objects are patched key by key, arrays and other values are replaced, unchanged keys are left out.
 */
export function mergePatchFor(previous: unknown, next: unknown): unknown {
  if (!isPlainObject(next) || !isPlainObject(previous)) return next;
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(previous)) if (!(key in next)) patch[key] = null;
  for (const [key, value] of Object.entries(next)) {
    if (!sameJson(previous[key], value)) patch[key] = mergePatchFor(previous[key], value);
  }
  return patch;
}
