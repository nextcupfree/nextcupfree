// A `fetch` for the SDK on top of a Playwright APIRequestContext. When the context
// belongs to a browser context (`context.request`), cookies set by responses land in
// that browser context, e.g. the staff session cookie from `/_test/staff-sessions`.
import type { APIRequestContext } from "@playwright/test";
import { createClient } from "@nextcupfree/sdk";

/** Statuses whose responses must not have a body (the Response constructor throws otherwise). */
const nullBodyStatuses = new Set([101, 204, 205, 304]);

export function requestFetch(request: APIRequestContext): typeof fetch {
  return async (input, init = {}) => {
    const url = input instanceof Request ? input.url : String(input);
    const body = init.body;
    if (body !== undefined && body !== null && typeof body !== "string") throw new Error("requestFetch supports only string bodies (the SDK sends JSON)");
    const res = await request.fetch(url, {
      method: init.method ?? "GET",
      headers: Object.fromEntries(new Headers(init.headers)),
      ...(typeof body === "string" ? { data: body } : {}),
      failOnStatusCode: false,
      maxRedirects: 0,
    });
    const headers = new Headers();
    for (const { name, value } of res.headersArray()) headers.append(name, value);
    const responseBody = nullBodyStatuses.has(res.status()) ? null : new Uint8Array(await res.body());
    return new Response(responseBody, { status: res.status(), headers });
  };
}

export type Sdk = ReturnType<typeof createClient>;

/** An SDK client on `<origin>/api/v1` that sends its requests through `request`. */
export function sdkOver(request: APIRequestContext, origin: string): Sdk {
  return createClient({ baseUrl: `${origin}/api/v1`, fetch: requestFetch(request), retries: 0 });
}
