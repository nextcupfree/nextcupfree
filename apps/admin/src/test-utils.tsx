// Mirrors apps/client/src/test-utils.tsx (staff defaults instead of guest ones); keep the server helpers in sync.
// Test-only helpers: a scripted protocol server, staff fixtures and an app renderer.
import type { Client } from "@nextcupfree/sdk";
import type { Locale } from "@nextcupfree/ui";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { createMemoryRouter, MemoryRouter, type RouteObject } from "react-router";
import { RouterProvider } from "react-router/dom";
import { AppProviders } from "./app/App.tsx";
import { createAppClient } from "./app/protocol-watch.ts";
import { routes as appRoutes } from "./app/router.tsx";
import type { Broadcast, Business, Customer, CustomerEntity, CustomerPack, FeedScan, Location, Meta, Operation, PackType, Partner, PrepaidPack, ProgramEntity, Redemption, Register, Segment, Session, StaffMember, Survey, SurveyResponse } from "./shared/types.ts";

export type ServerCall = { method: string; path: string; search: string; body: unknown; headers: Headers };
export type Reply = Response | { status?: number; body?: unknown };
export type Handler = (call: ServerCall) => Reply | Promise<Reply>;

export function errorBody(code: string, details?: Record<string, unknown>, message = code) {
  return { error: { code, message, ...(details ? { details } : {}) } };
}

export function sseResponse(events: { id: string; type: string; data: unknown }[]): Response {
  const text = events.map((e) => `id: ${e.id}\nevent: ${e.type}\ndata: ${JSON.stringify(e.data)}\n\n`).join("");
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(text));
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
}

export const meta: Meta = { protocol: "0.1.0", supports: ">=0.1.0 <0.2.0" };

/** Decoded `filter` query parameter of an entity list call. */
export function filterOf(call: ServerCall): unknown {
  const raw = new URLSearchParams(call.search).get("filter");
  return raw ? (JSON.parse(raw) as unknown) : undefined;
}

/**
 * Scripted server keyed by `"METHOD /path"` (path after `/api/v1`, no query).
 * Defaults: meta, no session (401), register events answer 501 (stream stops), empty entity lists.
 */
export function fakeServer(handlers: Record<string, Handler> = {}) {
  const calls: ServerCall[] = [];
  const all: Record<string, Handler> = {
    "GET /meta": () => ({ body: meta }),
    "GET /auth/session": () => ({ status: 401, body: errorBody("UNAUTHENTICATED") }),
    ...handlers,
  };
  const fetchImpl = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input), "http://localhost");
    const path = url.pathname.replace(/^\/api\/v1/, "");
    const method = (init.method ?? "GET").toUpperCase();
    const body = typeof init.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    const call: ServerCall = { method, path, search: url.search, body, headers: new Headers(init.headers) };
    calls.push(call);
    const handler = all[`${method} ${path}`] ?? fallback(method, path);
    const reply = handler ? await handler(call) : { status: 404, body: errorBody("NOT_FOUND") };
    if (reply instanceof Response) return reply;
    const status = reply.status ?? 200;
    if (status === 204 || status === 202) return new Response(null, { status });
    return new Response(JSON.stringify(reply.body ?? {}), { status, headers: { "content-type": "application/json" } });
  };
  const client: Client = createAppClient({ fetch: fetchImpl as typeof fetch, retries: 0, reconnectDelayMs: 5 });
  return { client, calls, find: (key: string) => calls.filter((c) => `${c.method} ${c.path}` === key) };
}

function fallback(method: string, path: string): Handler | undefined {
  if (method === "GET" && /^\/entities\/[^/]+$/.test(path)) return () => ({ body: { items: [] } });
  if (method === "GET" && /^\/registers\/[^/]+\/events$/.test(path)) return () => ({ status: 501, body: errorBody("NOT_IMPLEMENTED") });
  return undefined;
}

export type FakeServer = ReturnType<typeof fakeServer>;

const createdAt = "2026-12-01T09:00:00Z";

export const business: Business = {
  id: "bus_1",
  name: "Кофейня A",
  plan: { id: "free", features: [], quotas: { "locations.max": 1, "registers.max": 2, "programs.max": 1 } },
  trial: { status: "available" },
  paidPeriod: { status: "none" },
  createdAt,
};

export function owner(overrides: Partial<StaffMember> = {}): StaffMember {
  return { id: "stf_owner", role: "owner", displayName: "Анна", email: "owner@example.com", createdAt, ...overrides };
}

export function cashier(overrides: Partial<StaffMember> = {}): StaffMember {
  return { id: "stf_cashier", role: "cashier", displayName: "Борис", email: "cashier@example.com", locationIds: ["loc_1"], createdAt, ...overrides };
}

export function ownerSession(overrides: Partial<StaffMember> = {}): Session {
  return { staff: owner(overrides), business };
}

export function cashierSession(overrides: Partial<StaffMember> = {}): Session {
  return { staff: cashier(overrides), business };
}

/** An Owner session whose plan has these features (e.g. "broadcasts.segments"). */
export function sessionWithFeatures(features: string[], overrides: Partial<StaffMember> = {}): Session {
  return { staff: owner(overrides), business: { ...business, plan: { ...business.plan, features } } };
}

export function segment(overrides: Partial<Segment> = {}): Segment {
  return { id: "seg_1", name: "Все клиенты", query: { dataset: "customers" }, createdAt, ...overrides };
}

export function broadcast(overrides: Partial<Broadcast> = {}): Broadcast {
  return { id: "brc_1", segmentId: "seg_1", title: "Новое меню", body: "Попробуйте какао", status: "draft", createdAt, ...overrides };
}

/** The survey example of docs/protocol.md, a draft without the reward. */
export function survey(overrides: Partial<Survey> = {}): Survey {
  return {
    id: "srv_1",
    title: "Как вам у нас?",
    questions: [
      { id: "taste", kind: "rating", text: "Оцените вкус кофе", required: true },
      { id: "drink", kind: "single", text: "Что берёте чаще?", options: ["Капучино", "Латте", "Американо"], required: true },
      { id: "more", kind: "text", text: "Что добавить в меню?", required: false },
    ],
    status: "draft",
    showAfterAccrual: true,
    responses: 0,
    createdAt,
    ...overrides,
  };
}

export function surveyResponse(overrides: Partial<SurveyResponse> = {}): SurveyResponse {
  return { id: "srs_1", surveyId: "srv_1", customerId: "cus_1", answers: [{ questionId: "taste", rating: 5 }], createdAt, ...overrides };
}

/** A partnership seen from my side: «Пекарня B» with a logo, no offers, zero counters. */
export function partner(overrides: Partial<Partner> = {}): Partner {
  return {
    id: "prt_1",
    business: { id: "bus_2", name: "Пекарня B", branding: true, logoImageId: "img_logo" },
    stats: { joined: 0, firstPurchases: 0 },
    sent: 0,
    createdAt,
    ...overrides,
  };
}

export function location(overrides: Partial<Location> = {}): Location {
  return { id: "loc_1", name: "Ленина, 1", address: "ул. Ленина, 1", createdAt, ...overrides };
}

export function register(overrides: Partial<Register> = {}): Register {
  return { id: "reg_1", locationId: "loc_1", name: "Касса 1", code: "AB12CD34EF", createdAt, ...overrides };
}

/** The program example from docs/protocol.md ("Пример программы"). */
export function docsProgram(overrides: Partial<ProgramEntity> = {}): ProgramEntity {
  return {
    id: "prg_1",
    active: true,
    mechanic: "stamps",
    assetPack: "coffee-classic",
    counters: { stamps: { maxPerOperation: 3, maxPerDay: 5, cooldownMinutes: 0, welcome: 1, carryOver: false } },
    rewards: [{ id: "free-coffee", counter: "stamps", cost: 6, attrs: { public: { title: "Бесплатный кофе" } } }],
    createdAt,
    ...overrides,
  };
}

/** A points Program: 5 % cashback, up to 30 % of the bill in points, «Капучино» for 150, expiry after 90 days. */
export function pointsProgram(overrides: Partial<ProgramEntity> = {}): ProgramEntity {
  return {
    id: "prg_1",
    active: true,
    mechanic: "points",
    counters: { points: { carryOver: true, earn: { basisPoints: 500 }, spend: { maxPercent: 30 }, expireAfterDays: 90 } },
    rewards: [{ id: "reward-1", counter: "points", cost: 150, attrs: { public: { title: "Капучино" } } }],
    createdAt,
    ...overrides,
  };
}

export function customer(overrides: Partial<Customer> = {}): Customer {
  return { id: "cus_1", marker: "🦊 47", pushReady: false, balances: { prg_1: { stamps: 3 } }, lastSeenAt: "2026-12-08T10:00:00Z", ...overrides };
}

export function customerEntity(overrides: Partial<CustomerEntity> = {}): CustomerEntity {
  return { ...customer(), createdAt, ...overrides };
}

export function feedScan(overrides: Partial<FeedScan> = {}): FeedScan {
  const c = overrides.customer ?? customer();
  return { id: "scn_1", registerId: "reg_1", customerId: c.id, marker: c.marker, scannedAt: new Date().toISOString(), customer: c, ...overrides };
}

export function redemption(overrides: Partial<Redemption> = {}): Redemption {
  const now = Date.now();
  return {
    id: "rdm_1",
    customerId: "cus_1",
    programId: "prg_1",
    kind: "reward",
    rewardId: "free-coffee",
    counter: "stamps",
    cost: 6,
    status: "pending",
    registerId: "reg_1",
    requestedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 5 * 60_000).toISOString(),
    ...overrides,
  };
}

export function operation(overrides: Partial<Operation> = {}): Operation {
  return { id: "op_1", customerId: "cus_1", programId: "prg_1", counter: "stamps", kind: "accrual", amount: 1, staffId: "stf_cashier", registerId: "reg_1", createdAt, ...overrides };
}

export type RenderAppOptions = {
  route?: string;
  server?: FakeServer;
  /** Signed in as this session, signed out (`null`), or ask the fake server (`undefined`). */
  session?: Session | null;
  locale?: Locale;
  routes?: RouteObject[];
};

/** Renders the real routes (or given ones) at `route` with all providers. */
export function renderApp({ route = "/", server = fakeServer(), session, locale = "en", routes = appRoutes }: RenderAppOptions = {}) {
  const router = createMemoryRouter(routes, { initialEntries: [route] });
  const view = render(
    <AppProviders client={server.client} locale={locale} {...(session !== undefined ? { session } : {})}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { ...view, router, server };
}

/** Renders a single element with all providers inside a bare memory router (for links). */
export function renderWithProviders(ui: ReactElement, { server = fakeServer(), session, locale = "en" }: Omit<RenderAppOptions, "route" | "routes"> = {}) {
  const view = render(
    <AppProviders client={server.client} locale={locale} {...(session !== undefined ? { session } : {})}>
      <MemoryRouter>{ui}</MemoryRouter>
    </AppProviders>,
  );
  return { ...view, server };
}

export function packType(overrides: Partial<PackType> = {}): PackType {
  return { id: "pkt_1", title: "10 кофе", units: 10, price: { amount: 160000, currency: "RUB" }, active: true, createdAt, ...overrides };
}

/** A pack as staff see it on a Customer; without `undo` nothing can be undone. */
export function customerPack(overrides: Partial<CustomerPack> = {}): CustomerPack {
  return { id: "ppk_1", title: "10 кофе", units: 10, left: 7, price: { amount: 160000, currency: "RUB" }, status: "active", createdAt, ...overrides };
}

export function prepaidPack(overrides: Partial<PrepaidPack> = {}): PrepaidPack {
  return { ...customerPack(), packTypeId: "pkt_1", customerId: "cus_1", suggestedRefund: 112000, staffId: "stf_cashier", registerId: "reg_1", ...overrides };
}
