// Notices PROTOCOL_UNSUPPORTED in any API answer, not only in `GET /meta`, so the app can offer a reload.
import { createClient, type Client, type ClientOptions, type Locale } from "@nextcupfree/sdk";
import { locales } from "@nextcupfree/ui";

export const protocolUnsupportedEvent = "ncf:protocol-unsupported";

function isUnsupported(body: unknown): boolean {
  const error = (body as { error?: { code?: unknown } } | null)?.error;
  return error?.code === "PROTOCOL_UNSUPPORTED";
}

/** Wraps fetch: an error response with code PROTOCOL_UNSUPPORTED fires `protocolUnsupportedEvent` on `target`. */
export function watchProtocol(inner: typeof fetch = (input, init) => fetch(input, init), target: EventTarget = window): typeof fetch {
  return async (input, init) => {
    const response = await inner(input, init);
    if (response.ok || !response.headers.get("content-type")?.includes("json")) return response;
    response
      .clone()
      .json()
      .then(
        (body: unknown) => {
          if (!isUnsupported(body)) return;
          if (import.meta.env.DEV) console.info("[client] protocol unsupported by the server");
          target.dispatchEvent(new Event(protocolUnsupportedEvent));
        },
        () => undefined,
      );
    return response;
  };
}

/** The app's protocol client: same-origin API with the version watch. */
/** The app's current language, kept on `<html lang>`; sent as `Accept-Language` (e.g. for the recovery email). */
export function documentLocale(doc: Pick<Document, "documentElement"> = document): Locale | undefined {
  const lang = doc.documentElement.lang;
  return (locales as readonly string[]).includes(lang) ? (lang as Locale) : undefined;
}

export function createAppClient(options: Partial<ClientOptions> = {}): Client {
  return createClient({ baseUrl: "/api/v1", locale: () => documentLocale(), ...options, fetch: watchProtocol(options.fetch) });
}
