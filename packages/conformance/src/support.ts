// Shared helpers: per-actor cookie jars and a seeded world.
import { type Client, createClient, ProtocolError, Transport } from "@nextcupfree/sdk";
import type {
  Broadcast,
  BroadcastStatus,
  CardImportLink,
  GuestEvent,
  Operation,
  Partner,
  ProgramConfig,
  Query,
  RegisterEvent,
  Schemas,
  TestBusiness,
  TestBusinessInput,
  TestWalletUpdate,
  WalletPassLink,
  WalletProviderId,
} from "@nextcupfree/sdk";
import { createHash } from "node:crypto";
import { unzip } from "./zip.ts";

/** A `kind` of NotificationPayload. */
export type NotificationKind = Schemas["NotificationPayload"]["kind"];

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
  /** The app's language: the SDK sends it as `Accept-Language` on every request. */
  locale?: Schemas["Locale"];
  /** Extra headers on every request (e.g. a raw `Accept-Language`). */
  headers?: Record<string, string>;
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
    if (opts.headers !== undefined) transport.headers = opts.headers;
    this.client = createClient({ ...transport, reconnectDelayMs: 50, ...(opts.locale !== undefined ? { locale: opts.locale } : {}) });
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

/**
 * The points program example from docs/protocol.md: cashback 5 %, discount
 * up to 30 % of a receipt, a showcase reward for 150 points. `counter`
 * replaces options of the `points` counter (e.g. `expireAfterDays`).
 */
export function pointsProgram(counter: Partial<ProgramConfig["counters"][string]> = {}): ProgramConfig {
  return {
    mechanic: "points",
    counters: { points: { carryOver: true, earn: { basisPoints: 500 }, spend: { maxPercent: 30 }, ...counter } },
    rewards: [{ id: "reward-1", counter: "points", cost: 150, attrs: { public: { title: "Капучино" } } }],
  };
}

/** The program example with referrals: 2 to the referrer, 1 to the friend, at most `maxPer30Days` per referrer. */
export function referralProgram(referral: Partial<NonNullable<ProgramConfig["referral"]>> = {}, counter: Partial<ProgramConfig["counters"][string]> = {}): ProgramConfig {
  return { ...exampleProgram(counter), referral: { counter: "stamps", referrerBonus: 2, friendBonus: 1, maxPer30Days: 5, ...referral } };
}

/** The program example (with carry-over) and loyalty tiers by visits: silver from 2 visits (+100 %), gold from 4 (+200 %). */
export function tiersProgram(tiers: Partial<NonNullable<ProgramConfig["tiers"]>> = {}, counter: Partial<ProgramConfig["counters"][string]> = {}): ProgramConfig {
  return {
    ...exampleProgram({ carryOver: true, ...counter }),
    tiers: {
      basis: "visits",
      periodDays: 30,
      levels: [
        { id: "silver", threshold: 2, bonusPercent: 100, attrs: { public: { title: "Серебро" } } },
        { id: "gold", threshold: 4, bonusPercent: 200, attrs: { public: { title: "Золото" } } },
      ],
      ...tiers,
    },
  };
}

/** The program example (with carry-over) and happy hours: by default every day, all day, +100 %. */
export function happyHoursProgram(
  windows: NonNullable<ProgramConfig["happyHours"]>["windows"] = [{ days: [1, 2, 3, 4, 5, 6, 7], from: "00:00", to: "24:00", bonusPercent: 100 }],
  counter: Partial<ProgramConfig["counters"][string]> = {},
): ProgramConfig {
  return { ...exampleProgram({ carryOver: true, ...counter }), happyHours: { windows } };
}

/** The program example (with carry-over) and the birthday gift: ±3 days, +2 stamps, greeting on. */
export function birthdayProgram(birthday: Partial<NonNullable<ProgramConfig["birthday"]>> = { counter: "stamps", amount: 2 }, counter: Partial<ProgramConfig["counters"][string]> = {}): ProgramConfig {
  return { ...exampleProgram({ carryOver: true, ...counter }), birthday: { windowDays: 3, greeting: true, ...birthday } };
}

/** Month and day of `at` plus `days`, in a time zone (for a guest birthday relative to the server clock). */
export function localDate(at: Date, days = 0, timeZone = "Europe/Moscow"): { month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, month: "numeric", day: "numeric" }).formatToParts(new Date(at.getTime() + days * 86_400_000));
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { month: part("month"), day: part("day") };
}

/** ISO weekday (1 = Monday … 7 = Sunday) of `at` in a time zone. */
export function localWeekday(at: Date, timeZone = "Europe/Moscow"): number {
  const name = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short" }).format(at);
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(name) + 1;
}

/** The code of a Referral link (`<guest app>/invite?code=<code>`). */
export function referralCode(url: string): string {
  const code = new URL(url).searchParams.get("code");
  if (!code) throw new Error(`no code in ${url}`);
  return code;
}

/** A balance of a Customer as the Owner reads it. */
export async function balanceOf(owner: Actor, customerId: string, programId: string, counter: string): Promise<number | undefined> {
  const c = (await owner.client.entities.get("customer", customerId)) as { balances: Record<string, Record<string, number>> };
  return c.balances[programId]?.[counter];
}

/** When a balance expires (`Customer.balanceExpiresAt`), as the Owner reads it. */
export async function expiresAtOf(owner: Actor, customerId: string, programId: string, counter: string): Promise<string | undefined> {
  const c = (await owner.client.entities.get("customer", customerId)) as { balanceExpiresAt?: Record<string, Record<string, string>> };
  return c.balanceExpiresAt?.[programId]?.[counter];
}

/** Waits until a balance reaches `expected` (expiry runs in the background within seconds in test builds). */
export async function waitForBalance(owner: Actor, customerId: string, programId: string, counter: string, expected: number, timeoutMs = 6000) {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const balance = (await balanceOf(owner, customerId, programId, counter)) ?? 0;
    if (balance === expected) return;
    if (performance.now() > deadline) throw new Error(`${customerId}: balance ${balance} after ${timeoutMs} ms, expected ${expected}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** Operations of a Customer, as the Owner lists them. */
export async function operationsOf(owner: Actor, customerId: string) {
  return (await owner.client.entities.list("operation", { filter: [{ field: "customerId", op: "eq", value: customerId }] })).items as Operation[];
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

export type WorldOptions = {
  /** Changes to the free plan of business A (`/_test/businesses` `plan`). */
  planA?: NonNullable<TestBusinessInput["plan"]>;
  /** Changes to the free plan of business B. */
  planB?: NonNullable<TestBusinessInput["plan"]>;
};

/** Resets the server and seeds two businesses with staff and a guest. */
export async function world(program: ProgramConfig = exampleProgram(), opts: WorldOptions = {}): Promise<World> {
  await admin.client.testSupport.reset();
  clockOffset = 0;
  const inputA: TestBusinessInput = { name: "Кофейня A", locations: 2, program };
  if (opts.planA) inputA.plan = opts.planA;
  const a = await admin.client.testSupport.createBusiness(inputA);
  const inputB: TestBusinessInput = { name: "Кофейня B", locations: 1, program };
  if (opts.planB) inputB.plan = opts.planB;
  const b = await admin.client.testSupport.createBusiness(inputB);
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

/** The server's current time (the test clock included). */
export async function serverNow(): Promise<Date> {
  return new Date((await admin.client.testSupport.setClock(clockOffset)).now);
}

/** Seconds since local midnight of `at` in a time zone. */
function localSeconds(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return part("hour") * 3600 + part("minute") * 60 + part("second");
}

/** Moves the server clock forward to the next hh:mm local time of a time zone. */
export async function advanceToLocal(hour: number, minute = 0, timeZone = "Europe/Moscow"): Promise<Date> {
  const now = await serverNow();
  const delta = (hour * 3600 + minute * 60 - localSeconds(now, timeZone) + 86400) % 86400;
  if (delta > 0) await advance(delta);
  return new Date(now.getTime() + delta * 1000);
}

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

/**
 * Like protocolError, but skips the test when the server answers
 * NOT_IMPLEMENTED instead of the expected refusal.
 */
export async function refusal(ctx: { skip: (note?: string) => never }, fn: () => Promise<unknown>): Promise<ProtocolError> {
  const err = await protocolError(fn);
  if (err.code === "NOT_IMPLEMENTED") ctx.skip(`not implemented by the server: ${String(err.details["operation"] ?? "operation")}`);
  return err;
}

/** Lets a fresh stream subscribe before the first change. */
export const settle = () => new Promise((r) => setTimeout(r, 300));

type Stamped<E> = E & { at: number };

/** Collects events of a stream in the background. */
function collect<E extends { type: string; id: string }>(open: (signal: AbortSignal) => AsyncIterable<E>) {
  const ctrl = new AbortController();
  const events: Array<Stamped<E>> = [];
  const waiters: Array<() => void> = [];
  const done = (async () => {
    for await (const ev of open(ctrl.signal)) {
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
    async waitFor<T extends E>(pred: (ev: E) => ev is T, timeoutMs = 3000): Promise<Stamped<T>> {
      const deadline = performance.now() + timeoutMs;
      for (;;) {
        const hit = events.find((e) => pred(e));
        if (hit) return hit as Stamped<T>;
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

/** Collects events of a register stream in the background. */
export function listen(actor: Actor, registerId: string, lastEventId?: string) {
  return collect<RegisterEvent>((signal) =>
    actor.client.registers.events(registerId, lastEventId === undefined ? { signal } : { signal, lastEventId }),
  );
}

/** Collects events of the guest stream in the background. */
export function listenGuest(actor: Actor) {
  return collect<GuestEvent>((signal) => actor.client.guest.events({ signal }));
}

/** Event type guard, e.g. `ofType("redemption.confirmed")`. */
export function ofType<T extends string>(type: T) {
  return <E extends { type: string }>(ev: E): ev is Extract<E, { type: T }> => ev.type === type;
}

/** Scans a register of business A and returns the guest's Customer id there. */
export async function scanIn(b: TestBusiness, guest: Actor, location = 0): Promise<string> {
  return (await guest.client.guest.scan({ registerCode: loc(b, location).registerCode })).customer.id;
}

/** Another business with its Owner, e.g. a third partner (`/_test/businesses`). */
export async function otherBusiness(name: string, program: ProgramConfig = exampleProgram(), plan?: NonNullable<TestBusinessInput["plan"]>) {
  const input: TestBusinessInput = { name, locations: 1, program };
  if (plan) input.plan = plan;
  const business = await admin.client.testSupport.createBusiness(input);
  return { business, owner: await staff(`owner of ${name}`, business.businessId, "owner") };
}

/** The token of a Partner invite link (`<admin app>/partners/accept?token=<token>`). */
export function partnerInviteToken(url: string): string {
  const token = new URL(url).searchParams.get("token");
  if (!token) throw new Error(`no token in ${url}`);
  return token;
}

/** A Partnership: `inviter` creates a Partner invite and `acceptor` accepts it. Returns its id and both views. */
export async function partnerPair(inviter: Actor, acceptor: Actor): Promise<{ id: string; inviterView: Partner; acceptorView: Partner }> {
  const { token } = await inviter.client.partners.createInvite();
  const acceptorView = await acceptor.client.partners.acceptInvite(token);
  const inviterView = (await inviter.client.entities.get("partner", acceptorView.id)) as Partner;
  return { id: acceptorView.id, inviterView, acceptorView };
}

/** Writes the offer of the Owner's business in a Partnership (`null` removes it). */
export async function setPartnerOffer(owner: Actor, partnerId: string, myOffer: Schemas["PartnerPatch"]["myOffer"]): Promise<Partner> {
  return (await owner.client.entities.update("partner", partnerId, { myOffer } as never)) as Partner;
}

/**
 * The guest taps "Получить карту" on a Partner offer shown on the card of `customerId`'s business.
 * Returns the answer and the guest's card at the partner.
 */
export async function joinPartnerAs(guest: Actor, partnerId: string, customerId: string, idempotencyKey?: string) {
  const joined = await guest.client.guest.joinPartner(partnerId, { customerId }, idempotencyKey ? { idempotencyKey } : {});
  const card = joined.cards.find((c) => c.business.id === joined.businessId);
  if (!card) throw new Error(`no card of ${joined.businessId} after joinPartner`);
  return { joined, card };
}

/** Saves a Push subscription for the guest's device and the Marketing consent of one business. */
export async function makePushReady(guest: Actor, businessId: string) {
  return guest.client.guest.subscribePush({
    subscription: {
      endpoint: `https://push.example/${crypto.randomUUID()}`,
      keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" },
    },
    consent: { businessId, textVersion: "conformance-1" },
  });
}

/** Notifications of one kind the server would have sent to a Customer, newest first. */
export async function notificationsOf(customerId: string, kind: NotificationKind = "broadcast") {
  const { items } = await admin.client.testSupport.notifications({ customerId });
  return items.filter((n) => n.payload.kind === kind);
}

/** Waits until a Customer has `count` notifications of a kind (broadcasts are dispatched in the background). */
export async function waitForNotifications(customerId: string, count = 1, kind: NotificationKind = "broadcast", timeoutMs = 5000) {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const items = await notificationsOf(customerId, kind);
    if (items.length >= count) return items;
    if (performance.now() > deadline) throw new Error(`${customerId}: ${items.length} ${kind} notification(s) after ${timeoutMs} ms, expected ${count}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** Gives the background dispatch time to run, then returns the notifications of a kind. */
export async function notificationsAfterDispatch(customerId: string, kind: NotificationKind = "broadcast") {
  await new Promise((r) => setTimeout(r, 2500));
  return notificationsOf(customerId, kind);
}

/** Waits until a broadcast reaches a status. */
export async function waitForBroadcast(owner: Actor, broadcastId: string, status: BroadcastStatus, timeoutMs = 5000): Promise<Broadcast> {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const b = (await owner.client.entities.get("broadcast", broadcastId)) as Broadcast;
    if (b.status === status) return b;
    if (performance.now() > deadline) throw new Error(`broadcast ${broadcastId} is ${b.status} after ${timeoutMs} ms, expected ${status}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** The newest notification the server would have sent to a Customer. */
export async function lastNotification(customerId: string) {
  const { items } = await admin.client.testSupport.notifications({ customerId });
  const n = items[0];
  if (!n) throw new Error(`no notification for ${customerId}`);
  return n;
}

/** The newest email with a one-time link of a kind the server would have sent to an address. */
export async function lastEmail(to: string, kind: "sign-in" | "sign-up" | "invite" | "guest-recovery") {
  const { items } = await admin.client.testSupport.emails({ to });
  const e = items.find((x) => x.kind === kind);
  if (!e) throw new Error(`no ${kind} email to ${to}`);
  if (e.token === undefined) throw new Error(`${kind} email to ${to} has no token`);
  return { ...e, token: e.token };
}

/** Emails about low ratings to an address, newest first. */
export async function lowRatingEmails(to: string) {
  const { items } = await admin.client.testSupport.emails({ to });
  return items.filter((x) => x.kind === "low-rating");
}

/** Waits until an address has `count` emails about low ratings (they are sent in the background). */
export async function waitForLowRatingEmails(to: string, count: number, timeoutMs = 5000) {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const items = await lowRatingEmails(to);
    if (items.length >= count) return items;
    if (performance.now() > deadline) throw new Error(`${to}: ${items.length} low-rating email(s) after ${timeoutMs} ms, expected ${count}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** Weekly emails to an address, newest first. */
export async function weeklyEmails(to: string) {
  const { items } = await admin.client.testSupport.emails({ to });
  return items.filter((x) => x.kind === "weekly");
}

/** Waits until an address has `count` Weekly emails (they are sent in the background) and returns the newest. */
export async function waitForWeeklyEmail(to: string, count = 1, timeoutMs = 5000) {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const items = await weeklyEmails(to);
    const [newest] = items;
    if (newest && items.length === count) return newest;
    if (items.length > count || performance.now() > deadline) throw new Error(`${to}: ${items.length} weekly email(s) after ${timeoutMs} ms, expected ${count}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** Moves the server clock to hh:mm of the next Monday (from a Monday, a week ahead). */
export async function advanceToMonday(hour: number, minute = 0, timeZone = "Europe/Moscow"): Promise<Date> {
  const midnight = await advanceToLocal(0, 0, timeZone);
  await advance(((8 - localWeekday(midnight, timeZone)) % 7) * 86400);
  return advanceToLocal(hour, minute, timeZone);
}

/** Invites a staff member by email and signs them in: unlike `staff`, they have an address. */
export async function staffWithEmail(inviter: Actor, name: string, role: "owner" | "cashier") {
  const invite = await inviter.client.commands.staffInvite({ role });
  const token = new URL(invite.inviteUrl, origin).pathname.split("/").pop() ?? "";
  const email = freshEmail(name);
  const actor = new Actor(name);
  await actor.client.auth.acceptInvite({ token, email, displayName: name });
  const session = await actor.client.auth.verifyEmailLink({ token: (await lastEmail(email, "invite")).token });
  return { actor, email, staffId: session.staff.id };
}

let emailSeq = 0;
/** A fresh email address for one test. */
export const freshEmail = (name: string) => `${name}.${Date.now().toString(36)}.${++emailSeq}@conformance.example`;

/** Runs a report query and also returns its rows as objects keyed by column name. */
export async function query(actor: Actor, q: Query) {
  const result = await actor.client.reports.query(q);
  const names = result.columns.map((c) => c.name);
  const objects = result.rows.map((row) => Object.fromEntries(names.map((n, i) => [n, row[i]])) as Record<string, unknown>);
  return { ...result, objects };
}

/** A `time` value of a query result as milliseconds (compare instants, never strings). */
export function instant(value: unknown): number {
  if (typeof value !== "string") throw new Error(`not a time value: ${JSON.stringify(value)}`);
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) throw new Error(`not a time value: ${value}`);
  return ms;
}

/** Records of a CSV text (RFC 4180: quoted cells, doubled quotes, CRLF). The BOM must be removed before. */
export function parseCsv(text: string, delimiter = ","): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
      continue;
    }
    if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      record.push(cell);
      cell = "";
    } else if (ch === "\r" && text[i + 1] === "\n") {
      record.push(cell);
      records.push(record);
      record = [];
      cell = "";
      i++;
    } else cell += ch;
  }
  if (cell !== "" || record.length > 0) {
    record.push(cell);
    records.push(record);
  }
  return records;
}

/** A `POST /export` sent as is (no SDK): status, headers and the exact body bytes (the SDK's text() drops the BOM). */
export async function rawExport(ctx: { skip: (note?: string) => never }, actor: Actor, body: unknown) {
  const res = await actor.fetch(`${apiUrl}/export`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const bytes = new Uint8Array(await res.arrayBuffer());
  const text = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
  if (res.status === 501) ctx.skip("not implemented by the server: runExport");
  return { status: res.status, headers: res.headers, bytes, text };
}

/** `YYYY-MM-DD HH:MM:SS` of an instant in a time zone (the CSV time format of `/export`). */
export function wallTime(at: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(at));
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")} ${part("hour")}:${part("minute")}:${part("second")}`;
}

/** The token of a Claim link (`<guest app>/claim?token=<token>`). */
export function claimToken(link: CardImportLink): string {
  if (!link.claimUrl) throw new Error(`card import ${link.id} has no claimUrl`);
  const token = new URL(link.claimUrl).searchParams.get("token");
  if (!token) throw new Error(`no token in ${link.claimUrl}`);
  return token;
}

/** The code of a Bag code link (`<guest app>/bag?code=<code>`). */
export function bagCode(link: string | undefined): string {
  const url = new URL(link ?? "missing:link");
  const code = url.searchParams.get("code");
  if (!url.pathname.endsWith("/bag") || !code) throw new Error("not a Bag code link");
  return code;
}

/** A provider account as the simulated provider reports it. */
export type SocialAccount = { subject: string; email?: string; emailVerified?: boolean };

/** Enabled Social providers of the server (`/meta.socialProviders`). */
export async function socialProviders(): Promise<string[]> {
  return (await admin.client.meta()).socialProviders ?? [];
}

/** The sign-in state of a simulated provider's `authorizeUrl` (its `state` query parameter). */
export function stateOf(authorizeUrl: string): string {
  const state = new URL(authorizeUrl, serverUrl).searchParams.get("state");
  if (!state) throw new Error(`no state in ${authorizeUrl}`);
  return state;
}

/** What the simulated provider sends back to the app for a state and an account. */
export async function socialCallback(state: string, account: SocialAccount) {
  const input: Parameters<Client["testSupport"]["socialAuthorize"]>[0] = { state, subject: account.subject };
  if (account.email !== undefined) input.email = account.email;
  if (account.emailVerified !== undefined) input.emailVerified = account.emailVerified;
  return { state, params: (await admin.client.testSupport.socialAuthorize(input)).params };
}

/** Providers that answer with a form and come back through `socialReturn` (like Sign in with Apple). */
export const returnsByForm: ReadonlySet<string> = new Set(["apple"]);

/** The answer of `socialReturn`: status, `Location` and the error body when it refused. */
export type SocialReturned = { status: number; location: URL | null; error?: { code: string; details: Record<string, unknown> } };

/**
 * Posts (or gets) what a provider's page sends to `socialReturn`, as a cross-site browser would:
 * the provider's Origin, no cookies, redirects not followed.
 */
export async function socialReturn(
  provider: string,
  app: string,
  fields: Record<string, string>,
  opts: { method?: "POST" | "GET"; origin?: string | null; body?: string } = {},
): Promise<SocialReturned> {
  const method = opts.method ?? "POST";
  const form = new URLSearchParams(fields).toString();
  const url = `${apiUrl}/social/${encodeURIComponent(provider)}/return/${encodeURIComponent(app)}`;
  const headers = new Headers();
  const org = opts.origin === undefined ? "https://appleid.apple.com" : opts.origin;
  if (org !== null) headers.set("Origin", org);
  const init: RequestInit = { method, headers, redirect: "manual" };
  if (method === "POST") {
    headers.set("Content-Type", "application/x-www-form-urlencoded");
    init.body = opts.body ?? form;
  }
  const res = await fetch(method === "GET" ? `${url}?${form}` : url, init);
  const loc = res.headers.get("Location");
  const out: SocialReturned = { status: res.status, location: loc === null ? null : new URL(loc, serverUrl) };
  if (res.status >= 400) out.error = ((await res.json()) as { error: { code: string; details: Record<string, unknown> } }).error;
  else await res.body?.cancel();
  return out;
}

/**
 * Sends a provider's answer through `socialReturn` like the provider's page would (with a name field the
 * server must drop) and reads back what the app gets at `/social/<provider>`.
 */
export async function throughReturn(provider: string, app: "guest" | "staff", cb: { state: string; params: Record<string, string> }) {
  const back = await socialReturn(provider, app, { ...cb.params, state: cb.state, user: JSON.stringify({ name: { firstName: "Иван" } }) });
  if (back.status !== 303 || !back.location) throw new Error(`socialReturn answered ${back.status}`);
  const params = Object.fromEntries(back.location.searchParams);
  const { state = "", ...rest } = params;
  return { state, params: rest };
}

/** Starts a staff Social sign-in in the actor's browser; returns the state. */
export async function startStaffSocial(actor: Actor, provider: string, input: Parameters<Client["auth"]["social"]["start"]>[1]): Promise<string> {
  return stateOf((await actor.client.auth.social.start(provider, input)).authorizeUrl);
}

/** A whole staff Social sign-in through the simulated provider. */
export async function staffSocial(actor: Actor, provider: string, account: SocialAccount, input: Parameters<Client["auth"]["social"]["start"]>[1]) {
  const state = await startStaffSocial(actor, provider, input);
  const cb = await socialCallback(state, account);
  return actor.client.auth.social.complete(returnsByForm.has(provider) ? await throughReturn(provider, "staff", cb) : cb);
}

/** Starts «Привязать кабинет» in the guest's browser; returns the state. */
export async function startGuestSocial(guest: Actor, provider: string, returnTo?: string): Promise<string> {
  return stateOf((await guest.client.guest.recovery.social.start(provider, returnTo === undefined ? undefined : { returnTo })).authorizeUrl);
}

/** A whole «Привязать кабинет» through the simulated provider. */
export async function guestSocial(guest: Actor, provider: string, account: SocialAccount, returnTo?: string) {
  const state = await startGuestSocial(guest, provider, returnTo);
  const cb = await socialCallback(state, account);
  return guest.client.guest.recovery.social.complete(returnsByForm.has(provider) ? await throughReturn(provider, "guest", cb) : cb);
}

/** A fresh provider account id for one test. */
export const freshSubject = (name: string) => `${name}-${Date.now().toString(36)}-${++emailSeq}`;

// Wallet passes (docs/protocol.md «Карты в Wallet»).

/** Wallet providers enabled on the server (`/meta.walletProviders`). */
export async function walletProviders(): Promise<WalletProviderId[]> {
  return (await admin.client.meta()).walletProviders ?? [];
}

/** Adds a card of a Customer and Program to a Wallet; `key` fixes the Idempotency-Key. */
export function addWalletPass(guest: Actor, customerId: string, programId: string, provider: WalletProviderId, key?: string): Promise<WalletPassLink> {
  return guest.client.guest.addWalletPass(customerId, { programId, provider }, key === undefined ? {} : { idempotencyKey: key });
}

/** The last path segment of a link (the Apple download token or the Google JWT). */
export function lastSegment(url: string): string {
  return decodeURIComponent(new URL(url, serverUrl).pathname.split("/").pop() ?? "");
}

export type ApplePassField = { key: string; label?: string; value: unknown; changeMessage?: string };
export type ApplePassJson = {
  formatVersion: number;
  passTypeIdentifier: string;
  teamIdentifier: string;
  serialNumber: string;
  authenticationToken: string;
  webServiceURL: string;
  organizationName: string;
  backgroundColor?: string;
  voided?: boolean;
  barcodes?: { format: string; message: string; messageEncoding?: string; altText?: string }[];
  locations?: { latitude: number; longitude: number; relevantText?: string }[];
  storeCard: { primaryFields?: ApplePassField[]; secondaryFields?: ApplePassField[]; auxiliaryFields?: ApplePassField[]; backFields?: ApplePassField[] };
};
export type ApplePass = { json: ApplePassJson; files: Map<string, Uint8Array> };

/**
 * Reads a .pkpass: checks that `manifest.json` lists the SHA-1 of every other file
 * and that a signature is present (its validity is the server's own test).
 */
export function readApplePass(bytes: Uint8Array): ApplePass {
  const files = unzip(bytes);
  const text = (name: string) => {
    const f = files.get(name);
    if (!f) throw new Error(`pkpass has no ${name}`);
    return new TextDecoder().decode(f);
  };
  const manifest = JSON.parse(text("manifest.json")) as Record<string, string>;
  const signed = [...files.keys()].filter((n) => n !== "manifest.json" && n !== "signature").sort();
  if (JSON.stringify(Object.keys(manifest).sort()) !== JSON.stringify(signed)) throw new Error(`manifest lists ${Object.keys(manifest).join(",")}, files are ${signed.join(",")}`);
  for (const name of signed) {
    const sha1 = createHash("sha1").update(files.get(name) ?? new Uint8Array()).digest("hex");
    if (manifest[name] !== sha1) throw new Error(`manifest SHA-1 of ${name} does not match`);
  }
  if ((files.get("signature")?.length ?? 0) === 0) throw new Error("pkpass has an empty signature");
  return { json: JSON.parse(text("pass.json")) as ApplePassJson, files };
}

/** Downloads and reads the Apple pass of a link from `addWalletPass` (no cookie, like Safari). */
export async function applePassOf(link: WalletPassLink): Promise<ApplePass> {
  return readApplePass(await new Actor("safari", { origin: null }).client.walletApple.download(lastSegment(link.url)));
}

/** Numeric balances of an Apple pass by counter (`storeCard.primaryFields` keys `balance.<counter>`). */
export function appleBalances(pass: ApplePassJson): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of pass.storeCard.primaryFields ?? []) if (f.key.startsWith("balance.")) out[f.key.slice(8)] = Number(f.value);
  return out;
}

/** How an Apple device addresses a pass in the web service. */
export function appleAuth(pass: ApplePassJson, device = "conformance-device") {
  return { device, passType: pass.passTypeIdentifier, serial: pass.serialNumber, authToken: pass.authenticationToken };
}

export type GoogleObject = {
  id: string;
  classId: string;
  state: string;
  barcode: { type: string; value: string; alternateText?: string };
  loyaltyPoints?: { balance?: { int?: number } };
  secondaryLoyaltyPoints?: { balance?: { int?: number } };
  hexBackgroundColor?: string;
};
export type GoogleSaveJwt = { aud: string; typ: string; payload: { loyaltyClasses?: { id: string }[]; loyaltyObjects?: GoogleObject[] } };

/** Claims of the Google save JWT (the last path segment of the link); the signature is the server's own test. */
export function googleJwtOf(link: WalletPassLink): GoogleSaveJwt {
  const [, claims] = lastSegment(link.url).split(".");
  if (!claims) throw new Error(`not a JWT: ${link.url}`);
  return JSON.parse(Buffer.from(claims, "base64url").toString("utf8")) as GoogleSaveJwt;
}

/** Wallet updates the server would have sent for a Customer, newest first. */
export async function walletUpdatesOf(customerId: string): Promise<TestWalletUpdate[]> {
  return (await admin.client.testSupport.walletUpdates({ customerId })).items;
}

/** Waits for a Wallet update that matches (the server notices changes in the background). */
export async function waitForWalletUpdate(customerId: string, match: (u: TestWalletUpdate) => boolean, timeoutMs = 8000): Promise<TestWalletUpdate> {
  const deadline = performance.now() + timeoutMs;
  for (;;) {
    const found = (await walletUpdatesOf(customerId)).find(match);
    if (found) return found;
    if (performance.now() > deadline) throw new Error(`${customerId}: no matching Wallet update after ${timeoutMs} ms`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** The Pass code printed on a pass of a link from `addWalletPass`. */
export async function passCodeOf(link: WalletPassLink): Promise<string> {
  if (link.provider === "apple") return (await applePassOf(link)).json.barcodes?.[0]?.message ?? "";
  return googleJwtOf(link).payload.loyaltyObjects?.[0]?.barcode.value ?? "";
}
