// Mirrors apps/client/src/app/protocol-watch.ts; keep behavior in sync.
// Notices PROTOCOL_UNSUPPORTED in any API answer, not only in `GET /meta`, so the app can offer a reload.
// Admin addition: a 401 outside `/auth/*` means the staff session ended, so the app returns to sign-in.
import { createClient, type Client, type ClientOptions } from "@nextcupfree/sdk";
import { activeLocale } from "./locale.ts";

export const protocolUnsupportedEvent = "ncf:protocol-unsupported";
export const unauthenticatedEvent = "ncf:unauthenticated";

function isUnsupported(body: unknown): boolean {
  const error = (body as { error?: { code?: unknown } } | null)?.error;
  return error?.code === "PROTOCOL_UNSUPPORTED";
}

function requestPath(input: RequestInfo | URL): string {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return new URL(raw, "http://localhost").pathname;
}

/** A 401 from an API call other than sign-in itself (`/auth/*` answers 401 for "no session" by design). */
export function isSessionLost(status: number, path: string): boolean {
  return status === 401 && !/\/api\/v1\/auth\//.test(path);
}

/**
 * Wraps fetch: an error response with code PROTOCOL_UNSUPPORTED fires `protocolUnsupportedEvent`,
 * a lost session fires `unauthenticatedEvent` on `target`.
 */
export function watchProtocol(inner: typeof fetch = (input, init) => fetch(input, init), target: EventTarget = window): typeof fetch {
  return async (input, init) => {
    const response = await inner(input, init);
    if (response.ok) return response;
    if (isSessionLost(response.status, requestPath(input))) {
      if (import.meta.env.DEV) console.info("[admin] session lost");
      target.dispatchEvent(new Event(unauthenticatedEvent));
    }
    if (!response.headers.get("content-type")?.includes("json")) return response;
    response
      .clone()
      .json()
      .then(
        (body: unknown) => {
          if (!isUnsupported(body)) return;
          if (import.meta.env.DEV) console.info("[admin] protocol unsupported by the server");
          target.dispatchEvent(new Event(protocolUnsupportedEvent));
        },
        () => undefined,
      );
    return response;
  };
}

/** The app's protocol client: same-origin API in the app's language, with the version and session watch. */
export function createAppClient(options: Partial<ClientOptions> = {}): Client {
  return createClient({ baseUrl: "/api/v1", locale: activeLocale, ...options, fetch: watchProtocol(options.fetch) });
}
