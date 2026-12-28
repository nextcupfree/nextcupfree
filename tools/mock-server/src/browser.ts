// The mock inside a browser tab (`apps/demo`): the same state, services and router as the HTTP server,
// called through `fetch` functions. Nothing leaves the tab and nothing is stored.
import type { IncomingMessage, ServerResponse } from "node:http";
import { App } from "./app.ts";
import { utf8 } from "./platform/bytes.ts";
import type { OperationId } from "./platform/contract.ts";
import { setLogLevel } from "./platform/log.ts";
import { createRouter } from "./platform/router.ts";
import { handlers } from "./routes/index.ts";
import { startSweeper } from "./services/redemption.ts";
import type { S } from "./store/store.ts";

export type NotificationPayload = S["NotificationPayload"];

export type BrowserMock = {
  /** A `fetch` with its own cookies: one per visitor role (the guest's phone, the register). */
  createFetch: () => typeof fetch;
  /** Notifications the server would push; returns unsubscribe. */
  onNotification: (listener: (payload: NotificationPayload) => void) => () => void;
  /** Requests that succeeded, by protocol operation; returns unsubscribe. */
  onRequest: (listener: (operationId: OperationId) => void) => () => void;
  /** Ends event streams and timers. */
  close: () => void;
};

type Router = ReturnType<typeof createRouter>;

const add = <T>(set: Set<T>, item: T) => {
  set.add(item);
  return () => void set.delete(item);
};

export function createBrowserMock({ origin }: { origin: string }): BrowserMock {
  setLogLevel("error");
  const app = new App({
    host: "127.0.0.1",
    port: 0,
    origins: [],
    testSupport: true,
    guestAppUrl: origin,
    adminAppUrl: origin,
    planOffers: [],
    // Both need pages or devices outside the tab.
    socialProviders: [],
    walletProviders: [],
  });
  app.listening(0);
  const router = createRouter(app, handlers);
  const stopSweeper = startSweeper(app);
  const requestListeners = new Set<(operationId: OperationId) => void>();
  const succeeded = (method: string, pathname: string) => {
    const operationId = app.contract.match(method, pathname.replace("/api/v1", ""))?.route.operationId;
    if (operationId) for (const listener of requestListeners) listener(operationId);
  };
  return {
    createFetch: () => visitorFetch(router, origin, succeeded),
    onNotification: (listener) => add(app.notificationListeners, listener),
    onRequest: (listener) => add(requestListeners, listener),
    close: () => {
      stopSweeper();
      app.hub.reset();
    },
  };
}

function visitorFetch(router: Router, origin: string, succeeded: (method: string, pathname: string) => void): typeof fetch {
  const cookies = new Map<string, string>();
  return async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input, origin);
    const method = init.method ?? "GET";
    const signal = init.signal ?? undefined;
    signal?.throwIfAborted();
    const headers: Record<string, string> = { ...Object.fromEntries(new Headers(init.headers)), origin };
    if (cookies.size > 0) headers["cookie"] = [...cookies].map(([name, value]) => `${name}=${value}`).join("; ");
    const body = init.body == null ? undefined : new Uint8Array(await new Response(init.body).arrayBuffer());
    const response = await exchange(router, { method, url: url.pathname + url.search, headers, body }, (cookie) => keepCookie(cookies, cookie), signal);
    if (response.ok) succeeded(method, url.pathname);
    return response;
  };
}

function keepCookie(cookies: Map<string, string>, header: string): void {
  const [pair = "", ...attributes] = header.split("; ");
  const eq = pair.indexOf("=");
  if (attributes.includes("Max-Age=0")) cookies.delete(pair.slice(0, eq));
  else cookies.set(pair.slice(0, eq), pair.slice(eq + 1));
}

type RouterRequest = { method: string; url: string; headers: Record<string, string>; body: Uint8Array | undefined };

/** Runs the router with the parts of Node's request and response it uses; `write` turns the answer into a stream. */
function exchange(router: Router, request: RouterRequest, onCookie: (header: string) => void, signal: AbortSignal | undefined): Promise<Response> {
  return new Promise((resolve, reject) => {
    const headers = new Headers();
    const closeListeners: (() => void)[] = [];
    let status = 200;
    let stream: ReadableStreamDefaultController<Uint8Array> | undefined;
    let done = false;
    const close = () => {
      done = true;
      for (const listener of closeListeners.splice(0)) listener();
    };
    const setHeader = (name: string, value: string | readonly string[]) => {
      if (name === "Set-Cookie") for (const cookie of [value].flat()) onCookie(cookie);
      else headers.set(name, String(value));
    };
    const res = {
      headersSent: false,
      setHeader,
      writeHead(code: number, extra: Record<string, string> = {}) {
        status = code;
        res.headersSent = true;
        for (const [name, value] of Object.entries(extra)) setHeader(name, value);
      },
      write(text: string) {
        if (done) return;
        if (!stream) {
          const body = new ReadableStream<Uint8Array>({ start: (controller) => void (stream = controller), cancel: close });
          resolve(new Response(body, { status, headers }));
        }
        stream?.enqueue(utf8(text));
      },
      end(content?: string | Uint8Array<ArrayBuffer>) {
        if (done) return;
        if (stream) stream.close();
        else resolve(new Response(content ?? null, { status, headers }));
        close();
      },
      on(event: string, listener: () => void) {
        if (event === "close") closeListeners.push(listener);
      },
    };
    const req = {
      method: request.method,
      url: request.url,
      headers: request.headers,
      socket: {},
      async *[Symbol.asyncIterator]() {
        if (request.body) yield request.body;
      },
    };
    signal?.addEventListener(
      "abort",
      () => {
        if (done) return;
        stream?.error(signal.reason);
        close();
        reject(signal.reason as Error);
      },
      { once: true },
    );
    router(req as unknown as IncomingMessage, res as unknown as ServerResponse).catch(reject);
  });
}
