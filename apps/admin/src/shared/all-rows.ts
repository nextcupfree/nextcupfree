// Every row of a report query since a moment: `POST /query` returns a limited number of rows, so the
// period is asked in parts, and a truncated part in halves.
import type { Client } from "@nextcupfree/sdk";
import type { Query, QueryFilter } from "./types.ts";

const minuteMs = 60_000;
const sliceMs = 7 * 24 * 60 * minuteMs;
/** A slice this short is not split any more. */
const shortestSliceMs = minuteMs;

/** `[from, to)`; the last slice has no end, because the server clock may run ahead of the browser's. */
type Slice = { from: number; to?: number };

function weeks(from: number, now: number): Slice[] {
  const slices: Slice[] = [];
  let start = from;
  for (; start + sliceMs < now; start += sliceMs) slices.push({ from: start, to: start + sliceMs });
  return [...slices, { from: start }];
}

function within({ from, to }: Slice): QueryFilter[] {
  return [
    { field: "createdAt", op: "gte", value: new Date(from).toISOString() },
    ...(to === undefined ? [] : [{ field: "createdAt", op: "lt" as const, value: new Date(to).toISOString() }]),
  ];
}

/** Every row of a slice, split in half while the answer is truncated; `null` when even a minute has too many. */
async function allRows(sdk: Client, query: Query, slice: Slice, now: number): Promise<unknown[][] | null> {
  const result = await sdk.reports.query({ ...query, filters: [...(query.filters ?? []), ...within(slice)] });
  if (!result.truncated) return result.rows;
  const end = slice.to ?? now;
  if (end - slice.from <= shortestSliceMs) return null;
  const middle = Math.floor((slice.from + end) / 2);
  const older = await allRows(sdk, query, { from: slice.from, to: middle }, now);
  const newer = older && (await allRows(sdk, query, { ...slice, from: middle }, now));
  return newer && [...older, ...newer];
}

/**
 * Rows of `query` with `createdAt` from `from` on; `null` when the server cannot return them all.
 * Weeks are asked in parallel. `oneByOne` starts with the whole period and sends one request at a time:
 * the server runs few report queries at once, for all businesses.
 */
export async function rowsSince(sdk: Client, query: Query, from: number, now: number, { oneByOne = false } = {}): Promise<unknown[][] | null> {
  if (oneByOne) return allRows(sdk, query, { from }, now);
  const parts = await Promise.all(weeks(from, now).map((slice) => allRows(sdk, query, slice, now)));
  return parts.some((part) => part === null) ? null : parts.flatMap((part) => part ?? []);
}
