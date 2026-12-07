import { type Context, enc, type EventsOptions, stream } from "./context.ts";
import type { Body, Ok, QueryOf, RegisterEvent } from "./types.ts";

/** Register screen: Scan feed, live events, Guest code lookup. */
export function registers(ctx: Context) {
  const { t } = ctx;
  return {
    /** Scan feed of a register: last 30 minutes, newest first. */
    scans: (registerId: string, query: QueryOf<"listRegisterScans"> = {}): Promise<Ok<"listRegisterScans">> =>
      t.request("GET", `/registers/${enc(registerId)}/scans`, { query }),
    /** Live register events; reconnects with Last-Event-ID, drops duplicates. */
    events: (registerId: string, o: EventsOptions = {}): AsyncGenerator<RegisterEvent> =>
      stream<RegisterEvent>(ctx, `/registers/${enc(registerId)}/events`, o),
    /** Find (or create) the Customer of a scanned Guest code. */
    lookup: (registerId: string, input: Body<"lookupCustomer">): Promise<Ok<"lookupCustomer">> =>
      t.request("POST", `/registers/${enc(registerId)}/lookup`, { body: input }),
  };
}
