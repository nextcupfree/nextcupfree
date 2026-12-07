// Shared helpers: per-actor cookie jars and a seeded world.
import { type Client, createClient, ProtocolError, Transport } from "@nextcupfree/sdk";
import type { ProgramConfig, RegisterEvent, TestBusiness } from "@nextcupfree/sdk";

export const serverUrl = (() => {
  const url = process.env.SERVER_URL;
  if (!url) throw new Error("SERVER_URL is not set: run via `pnpm conformance --server <url>`");
  return url;
})();
export const apiUrl = `${serverUrl}/api/v1`;
export const origin = new URL(serverUrl).origin;

export type ActorOptions = {
  /** Origin header to send; null sends none. Default: the server origin. */
  origin?: string | null;
  /** Fixed Idempotency-Key for every mutation (idempotency tests). */
  idempotencyKey?: string;
};

/** A browser-like actor: its own cookie jar and Origin header. */
export class Actor {
  readonly jar = new Map<string, string>();
  readonly client: Client;
  readonly fetch: typeof fetch;

  constructor(readonly name: string, opts: ActorOptions = {}) {
    const org = opts.origin === undefined ? origin : opts.origin;
    this.fetch = async (input, init = {}) => {
      const headers = new Headers(init.headers);
      if (this.jar.size > 0) headers.set("Cookie", [...this.jar].map(([k, v]) => `${k}=${v}`).join("; "));
      if (org !== null) headers.set("Origin", org);
      const res = await fetch(input, { ...init, headers });
      for (const c of res.headers.getSetCookie()) {
        const [pair = ""] = c.split(";");
        const eq = pair.indexOf("=");
        if (eq > 0) this.jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
      }
      return res;
    };
    const transport: ConstructorParameters<typeof Transport>[0] = { baseUrl: apiUrl, fetch: this.fetch, retryDelayMs: 50 };
    if (opts.idempotencyKey !== undefined) {
      const key = opts.idempotencyKey;
      transport.newIdempotencyKey = () => key;
    }
    this.client = createClient({ ...transport, reconnectDelayMs: 50 });
  }

  /** Same jar, other options (e.g. another Origin or a fixed key). */
  with(opts: ActorOptions): Actor {
    const a = new Actor(this.name, opts);
    for (const [k, v] of this.jar) a.jar.set(k, v);
    return a;
  }

  has(cookie: string): boolean {
    return this.jar.has(cookie);
  }
}

/** The program example from docs/protocol.md. */
export function exampleProgram(overrides: Partial<ProgramConfig["counters"][string]> = {}): ProgramConfig {
  return {
    mechanic: "stamps",
    assetPack: "coffee-classic",
    counters: { stamps: { maxPerOperation: 3, maxPerDay: 5, cooldownMinutes: 0, ...overrides } },
    rewards: [{ id: "free-coffee", counter: "stamps", cost: 6, attrs: { public: { title: "Бесплатный кофе" } } }],
  };
}

export const admin = new Actor("admin");

export type World = {
  a: TestBusiness;
  b: TestBusiness;
  ownerA: Actor;
  cashierA: Actor; // limited to a.locations[0]
  ownerB: Actor;
  guest: Actor;
};

/** Resets the server and seeds two businesses with staff and a guest. */
export async function world(program: ProgramConfig = exampleProgram()): Promise<World> {
  await admin.client.testSupport.reset();
  clockOffset = 0;
  const a = await admin.client.testSupport.createBusiness({ name: "Кофейня A", locations: 2, program });
  const b = await admin.client.testSupport.createBusiness({ name: "Кофейня B", locations: 1, program });
  const ownerA = await staff("ownerA", a.businessId, "owner");
  const cashierA = await staff("cashierA", a.businessId, "cashier", [loc(a, 0).locationId]);
  const ownerB = await staff("ownerB", b.businessId, "owner");
  return { a, b, ownerA, cashierA, ownerB, guest: new Actor("guest") };
}

export async function staff(name: string, businessId: string, role: "owner" | "cashier", locationIds?: string[]): Promise<Actor> {
  const actor = new Actor(name);
  await actor.client.testSupport.createStaffSession(locationIds ? { businessId, role, locationIds } : { businessId, role });
  if (!actor.has("ncf_staff")) throw new Error(`${name}: no ncf_staff cookie after createStaffSession`);
  return actor;
}

export function loc(b: TestBusiness, i: number): TestBusiness["locations"][number] {
  const l = b.locations[i];
  if (!l) throw new Error(`business has no location ${i}`);
  return l;
}

/** Runs fn and returns the ProtocolError it throws (fails if it resolves). */
export async function protocolError(fn: () => Promise<unknown>): Promise<ProtocolError> {
  try {
    await fn();
  } catch (err) {
    if (err instanceof ProtocolError) return err;
    throw err;
  }
  throw new Error("expected a ProtocolError, but the call succeeded");
}

/** Moves the server clock forward by seconds (cumulative within a test). */
export async function advance(seconds: number): Promise<void> {
  clockOffset += seconds;
  await admin.client.testSupport.setClock(clockOffset);
}
let clockOffset = 0;

/**
 * Runs fn; if the server answers NOT_IMPLEMENTED, skips the test instead of
 * failing it (a server may implement protocol v0.1 step by step).
 */
export async function skipIfNotImplemented<T>(ctx: { skip: (note?: string) => never }, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ProtocolError && err.code === "NOT_IMPLEMENTED") {
      ctx.skip(`not implemented by the server: ${String(err.details["operation"] ?? "operation")}`);
    }
    throw err;
  }
}

/** Lets a fresh stream subscribe before the first change. */
export const settle = () => new Promise((r) => setTimeout(r, 300));

/** Collects events of a register stream in the background. */
export function listen(actor: Actor, registerId: string, lastEventId?: string) {
  const ctrl = new AbortController();
  const events: Array<RegisterEvent & { at: number }> = [];
  const waiters: Array<() => void> = [];
  const opts = lastEventId === undefined ? { signal: ctrl.signal } : { signal: ctrl.signal, lastEventId };
  const done = (async () => {
    for await (const ev of actor.client.registers.events(registerId, opts)) {
      events.push({ ...ev, at: performance.now() });
      for (const w of waiters.splice(0)) w();
    }
  })().catch((err: unknown) => {
    if (!ctrl.signal.aborted) throw err;
  });
  return {
    events,
    stop: async () => {
      ctrl.abort();
      await done;
    },
    /** Waits until pred matches an event. */
    async waitFor<T extends RegisterEvent>(pred: (ev: RegisterEvent) => ev is T, timeoutMs = 3000): Promise<T & { at: number }> {
      const deadline = performance.now() + timeoutMs;
      for (;;) {
        const hit = events.find((e) => pred(e));
        if (hit) return hit as T & { at: number };
        const left = deadline - performance.now();
        if (left <= 0) throw new Error(`no matching event within ${timeoutMs} ms; got ${events.map((e) => e.type).join(", ")}`);
        await new Promise<void>((resolve) => {
          waiters.push(resolve);
          setTimeout(resolve, left);
        });
      }
    },
  };
}

