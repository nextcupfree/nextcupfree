import type { components } from "./generated/schema.ts";
import { Transport, type TransportOptions } from "./transport/http.ts";
import { type ServerEvent, subscribe, type SubscribeOptions } from "./transport/sse.ts";

type Schemas = components["schemas"];
export type Meta = Schemas["Meta"];
export type GuestScanInput = Schemas["GuestScanInput"];
export type GuestScanResult = Schemas["GuestScanResult"];
export type ScanFeed = Schemas["ScanFeed"];
export type FeedScan = Schemas["FeedScan"];
export type AccrualCreateInput = Schemas["AccrualCreateInput"];
export type AccrualResult = Schemas["AccrualResult"];
export type ScanCreatedEvent = Schemas["ScanCreatedEvent"];
export type AccrualCreatedEvent = Schemas["AccrualCreatedEvent"];
export type ProgramConfig = Schemas["ProgramConfig"];
export type TestBusinessInput = Schemas["TestBusinessInput"];
export type TestBusiness = Schemas["TestBusiness"];
export type TestStaffSessionInput = Schemas["TestStaffSessionInput"];
export type TestStaffSession = Schemas["TestStaffSession"];
export type TestClock = Schemas["TestClock"];

/** Events of a register stream. */
export type RegisterEvent =
  | (ServerEvent<ScanCreatedEvent> & { type: "scan.created" })
  | (ServerEvent<AccrualCreatedEvent> & { type: "accrual.created" });

export type ClientOptions = TransportOptions & {
  /** Reconnect delay of event streams (default 1000 ms). */
  reconnectDelayMs?: number;
};

export type EventsOptions = Pick<SubscribeOptions, "lastEventId" | "signal">;

/** Creates a protocol client for the first slice. */
export function createClient(opts: ClientOptions) {
  const t = new Transport(opts);
  const enc = encodeURIComponent;
  return {
    transport: t,

    meta: (): Promise<Meta> => t.request("GET", "/meta"),

    guest: {
      /** Scan a register code; sets the device cookie on first scan. */
      scan: (input: GuestScanInput): Promise<GuestScanResult> => t.request("POST", "/guest/scan", { body: input }),
    },

    registers: {
      /** Scan feed of a register: last 30 minutes, newest first. */
      scans: (registerId: string, query: { since?: string } = {}): Promise<ScanFeed> =>
        t.request("GET", `/registers/${enc(registerId)}/scans`, { query }),

      /** Live register events; reconnects with Last-Event-ID, drops duplicates. */
      events: (registerId: string, o: EventsOptions = {}): AsyncGenerator<RegisterEvent> => {
        const sub: SubscribeOptions = { fetch: t.fetch, headers: t.headers, ...o };
        if (opts.reconnectDelayMs !== undefined) sub.reconnectDelayMs = opts.reconnectDelayMs;
        return subscribe(t.url(`/registers/${enc(registerId)}/events`), sub) as AsyncGenerator<RegisterEvent>;
      },
    },

    commands: {
      /** Accrue units to a customer (staff only). */
      accrualCreate: (input: AccrualCreateInput): Promise<AccrualResult> =>
        t.request("POST", "/commands/accrual.create", { body: input }),
    },

    /**
     * Test-support extension (`/_test/*`). Exists only in test builds of a
     * server; production servers answer 404.
     */
    testSupport: {
      reset: (): Promise<void> => t.request("POST", "/_test/reset"),
      createBusiness: (input: TestBusinessInput = {}): Promise<TestBusiness> =>
        t.request("POST", "/_test/businesses", { body: input }),
      createStaffSession: (input: TestStaffSessionInput): Promise<TestStaffSession> =>
        t.request("POST", "/_test/staff-sessions", { body: input }),
      setClock: (offsetSeconds: number): Promise<TestClock> => t.request("POST", "/_test/clock", { body: { offsetSeconds } }),
    },
  };
}

export type Client = ReturnType<typeof createClient>;
