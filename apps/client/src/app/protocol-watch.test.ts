import { describe, expect, it } from "vitest";
import { errorBody } from "../test-utils.tsx";
import { createAppClient, documentLocale, protocolUnsupportedEvent, watchProtocol } from "./protocol-watch.ts";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

/** Runs one request through the wrapper and counts events after the body was parsed. */
async function run(response: Response) {
  const target = new EventTarget();
  let fired = 0;
  target.addEventListener(protocolUnsupportedEvent, () => (fired += 1));
  const result = await watchProtocol(async () => response, target)("/api/v1/guest/cards");
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { result, fired };
}

describe("watchProtocol", () => {
  it("fires on PROTOCOL_UNSUPPORTED and leaves the body to the caller", async () => {
    const { result, fired } = await run(json(400, errorBody("PROTOCOL_UNSUPPORTED")));
    expect(fired).toBe(1);
    expect(await result.json()).toEqual(errorBody("PROTOCOL_UNSUPPORTED"));
  });

  it.each([
    ["a successful answer", () => json(200, { cards: [] })],
    ["another error code", () => json(404, errorBody("NOT_FOUND"))],
    ["a non-JSON error", () => new Response("Bad gateway", { status: 502, headers: { "content-type": "text/html" } })],
    ["a malformed JSON error", () => new Response("{", { status: 500, headers: { "content-type": "application/json" } })],
  ])("ignores %s", async (_, response) => {
    const { result, fired } = await run(response());
    expect(fired).toBe(0);
    expect(result.bodyUsed).toBe(false);
  });
});

describe("app language", () => {
  it("reads a supported <html lang> and ignores anything else", () => {
    const doc = (lang: string) => ({ documentElement: { lang } }) as unknown as Document;
    expect(documentLocale(doc("uz"))).toBe("uz");
    expect(documentLocale(doc("fr"))).toBeUndefined();
    expect(documentLocale(doc(""))).toBeUndefined();
  });

  it("sends the current language as Accept-Language", async () => {
    const seen: (string | null)[] = [];
    const fetch: typeof globalThis.fetch = async (input, init) => {
      seen.push(new Headers(init?.headers ?? (input as Request).headers).get("Accept-Language"));
      return json(200, { cards: [] });
    };
    const client = createAppClient({ baseUrl: "http://s/api/v1", fetch });
    document.documentElement.lang = "de";
    await client.guest.cards();
    document.documentElement.lang = "kk";
    await client.guest.cards();
    expect(seen).toEqual(["de", "kk"]);
  });
});
