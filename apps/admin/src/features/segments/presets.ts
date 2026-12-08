// Segment rules the editor offers: each one is a fixed customers query (docs/protocol.md, «Рассылки»).
import type { Query, QueryFilter } from "../../shared/types.ts";

export type Preset = "all" | "recent" | "lapsed" | "new";

export const presets: readonly Preset[] = ["all", "recent", "lapsed", "new"];

export const defaultDays = 30;
export const maxDays = 3650;

const rules: Record<Exclude<Preset, "all">, Pick<QueryFilter, "field" | "op">> = {
  recent: { field: "lastSeenAt", op: "gte" },
  lapsed: { field: "lastSeenAt", op: "lt" },
  new: { field: "createdAt", op: "gte" },
};

/** The query a preset stands for; `all` has no filters. */
export function toQuery(preset: Preset, days: number): Query {
  if (preset === "all") return { dataset: "customers" };
  return { dataset: "customers", filters: [{ ...rules[preset], value: `-${days}d` }] };
}

export type PresetValue = { preset: Preset; days: number | undefined };

/** The preset a stored query came from, or "custom" when no preset matches it. */
export function fromQuery(query: Query): PresetValue | "custom" {
  if (query.dataset !== "customers") return "custom";
  const filters = query.filters ?? [];
  if (filters.length === 0) return { preset: "all", days: undefined };
  const [filter] = filters;
  if (filters.length !== 1 || !filter || typeof filter.value !== "string") return "custom";
  const days = /^-(\d+)d$/.exec(filter.value)?.[1];
  if (!days) return "custom";
  for (const [preset, rule] of Object.entries(rules) as [Exclude<Preset, "all">, Pick<QueryFilter, "field" | "op">][]) {
    if (rule.field === filter.field && rule.op === filter.op) return { preset, days: Number(days) };
  }
  return "custom";
}

/** Whether a query needs the plan feature broadcasts.segments to be sent to. */
export function hasConditions(query: Query): boolean {
  return (query.filters ?? []).length > 0;
}
