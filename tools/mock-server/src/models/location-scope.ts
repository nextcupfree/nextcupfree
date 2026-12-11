// The `locationIds` field of a Program or Staff request (docs/protocol.md, «Точки программы и кассира»).
import { invalid } from "../platform/errors.ts";

export type LocationScopeChange = { kind: "keep" } | { kind: "all" } | { kind: "list"; ids: string[] };

/** Absent keeps the Locations, `null` returns to all Locations (also later ones), a list replaces them; `[]` is refused. */
export function locationScopeChange(body: Record<string, unknown>): LocationScopeChange {
  const value = body["locationIds"];
  if (value === undefined) return { kind: "keep" };
  if (value === null) return { kind: "all" };
  if (!Array.isArray(value) || value.length === 0 || !value.every((id) => typeof id === "string")) {
    throw invalid("locationIds", "locationIds must name at least one Location; omit it (or send null in a PATCH) for all Locations");
  }
  return { kind: "list", ids: value };
}
