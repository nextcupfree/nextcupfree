// Test-only helpers: a scripted protocol server, fixtures and an app renderer.
import type { Client } from "@nextcupfree/sdk";
import type { Locale } from "@nextcupfree/ui";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { createMemoryRouter, type RouteObject } from "react-router";
import { createAppClient } from "./app/protocol-watch.ts";
import { RouterProvider } from "react-router/dom";
import { AppProviders } from "./app/App.tsx";
import { routes as appRoutes } from "./app/router.tsx";
import { initialCardsState, type CardsState } from "./shared/cards-store.tsx";
import type { Customer, GuestCard, Meta, Program, PublicBusiness } from "./shared/types.ts";

export type ServerCall = { method: string; path: string; search: string; body: unknown; headers: Headers };
export type Reply = Response | { status?: number; body?: unknown };
export type Handler = (call: ServerCall) => Reply | Promise<Reply>;

export function errorBody(code: string, message = code) {
  return { error: { code, message } };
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

export const meta: Meta = { protocol: "0.1.0", supports: ">=0.1.0 <0.2.0", vapidPublicKey: "BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA" };

/**
 * Scripted server keyed by `"METHOD /path"` (path after `/api/v1`, no query).
 * Defaults: meta, empty cards, guest events answer 501 (stream stops).
 */
export function fakeServer(handlers: Record<string, Handler> = {}) {
  const calls: ServerCall[] = [];
  const all: Record<string, Handler> = {
    "GET /meta": () => ({ body: meta }),
    "GET /guest/cards": () => ({ body: { cards: [] } }),
    "GET /guest/events": () => ({ status: 501, body: errorBody("NOT_IMPLEMENTED") }),
    ...handlers,
  };
  const fetchImpl = async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input), "http://localhost");
    const path = url.pathname.replace(/^\/api\/v1/, "");
    const method = (init.method ?? "GET").toUpperCase();
    const body = typeof init.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    const call: ServerCall = { method, path, search: url.search, body, headers: new Headers(init.headers) };
    calls.push(call);
    const handler = all[`${method} ${path}`];
    const reply = handler ? await handler(call) : { status: 404, body: errorBody("NOT_FOUND") };
    if (reply instanceof Response) return reply;
    const status = reply.status ?? 200;
    if (status === 204 || status === 202) return new Response(null, { status });
    return new Response(JSON.stringify(reply.body ?? {}), { status, headers: { "content-type": "application/json" } });
  };
  const client: Client = createAppClient({ fetch: fetchImpl as typeof fetch, retries: 0, reconnectDelayMs: 5 });
  return { client, calls, find: (key: string) => calls.filter((c) => `${c.method} ${c.path}` === key) };
}

/** The program example from docs/protocol.md ("Пример программы"). */
export const docsProgram: Program = {
  id: "prg_1",
  active: true,
  mechanic: "stamps",
  assetPack: "coffee-classic",
  counters: { stamps: { maxPerOperation: 3, maxPerDay: 5, cooldownMinutes: 0, welcome: 1, carryOver: false } },
  rewards: [{ id: "free-coffee", counter: "stamps", cost: 6, attrs: { public: { title: "Бесплатный кофе" } } }],
};

/** A points Program: 5 % cashback, up to 30 % of the bill in points, «Капучино» for 150, expiry after 90 days. */
export const pointsProgram: Program = {
  id: "prg_1",
  active: true,
  mechanic: "points",
  counters: { points: { carryOver: true, earn: { basisPoints: 500 }, spend: { maxPercent: 30 }, expireAfterDays: 90 } },
  rewards: [{ id: "reward-1", counter: "points", cost: 150, attrs: { public: { title: "Капучино" } } }],
};

export const business: PublicBusiness = { id: "bus_1", name: "Кофейня A", branding: false };

export function customer(overrides: Partial<Customer> = {}): Customer {
  return { id: "cus_1", marker: "🦊 47", pushReady: false, balances: { prg_1: { stamps: 3 } }, lastSeenAt: "2026-12-08T10:00:00Z", ...overrides };
}

export function card(overrides: Partial<GuestCard> = {}): GuestCard {
  return { business, customer: customer(), programs: [docsProgram], marketingConsent: false, ...overrides };
}

export function cardsState(cards: GuestCard[], extra: Partial<CardsState> = {}): CardsState {
  return { ...initialCardsState, status: "ready", cards: Object.fromEntries(cards.map((c) => [c.business.id, c])), ...extra };
}

export type RenderAppOptions = {
  route?: string;
  server?: ReturnType<typeof fakeServer>;
  cards?: CardsState;
  locale?: Locale;
  routes?: RouteObject[];
};

/** Renders the real routes (or given ones) at `route` with all providers. */
export function renderApp({ route = "/", server = fakeServer(), cards, locale = "en", routes = appRoutes }: RenderAppOptions = {}) {
  const router = createMemoryRouter(routes, { initialEntries: [route] });
  const view = render(
    <AppProviders client={server.client} locale={locale} {...(cards ? { initialCards: cards } : {})}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { ...view, router, server };
}

/** Renders a single element with all providers (no router). */
export function renderWithProviders(ui: ReactElement, { server = fakeServer(), cards, locale = "en" }: Omit<RenderAppOptions, "route" | "routes"> = {}) {
  const view = render(
    <AppProviders client={server.client} locale={locale} {...(cards ? { initialCards: cards } : {})}>
      {ui}
    </AppProviders>,
  );
  return { ...view, server };
}

/** Sets or removes the camera API of the browser; returns a function that puts the original back. */
export function stubCamera(present: boolean): () => void {
  const original = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  // The camera never starts: these tests only need the API to exist.
  const mediaDevices = present ? { getUserMedia: () => new Promise<MediaStream>(() => undefined) } : undefined;
  Object.defineProperty(navigator, "mediaDevices", { value: mediaDevices, configurable: true });
  return () => {
    if (original) Object.defineProperty(navigator, "mediaDevices", original);
    else Reflect.deleteProperty(navigator, "mediaDevices");
  };
}
