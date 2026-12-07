// Mirrors apps/client/src/app/protocol-watch.test.ts; keep behavior in sync.
import { describe, expect, it } from "vitest";
import { errorBody } from "../test-utils.tsx";
import { protocolUnsupportedEvent, unauthenticatedEvent, watchProtocol } from "./protocol-watch.ts";

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

/** Runs one request through the wrapper and counts events after the body was parsed. */
async function run(response: Response, path = "/api/v1/entities/location") {
  const target = new EventTarget();
  const fired = { unsupported: 0, unauthenticated: 0 };
  target.addEventListener(protocolUnsupportedEvent, () => (fired.unsupported += 1));
  target.addEventListener(unauthenticatedEvent, () => (fired.unauthenticated += 1));
  const result = await watchProtocol(async () => response, target)(path);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { result, fired };
}

describe("watchProtocol", () => {
  it("fires on PROTOCOL_UNSUPPORTED and leaves the body to the caller", async () => {
    const { result, fired } = await run(json(400, errorBody("PROTOCOL_UNSUPPORTED")));
    expect(fired).toEqual({ unsupported: 1, unauthenticated: 0 });
    expect(await result.json()).toEqual(errorBody("PROTOCOL_UNSUPPORTED"));
  });

  it.each([
    ["a successful answer", () => json(200, { items: [] })],
    ["another error code", () => json(404, errorBody("NOT_FOUND"))],
    ["a non-JSON error", () => new Response("Bad gateway", { status: 502, headers: { "content-type": "text/html" } })],
    ["a malformed JSON error", () => new Response("{", { status: 500, headers: { "content-type": "application/json" } })],
  ])("ignores %s", async (_, response) => {
    const { result, fired } = await run(response());
    expect(fired).toEqual({ unsupported: 0, unauthenticated: 0 });
    expect(result.bodyUsed).toBe(false);
  });

  it("reports a lost session for a 401 outside /auth", async () => {
    const { fired } = await run(json(401, errorBody("UNAUTHENTICATED")), "/api/v1/entities/location?limit=200");
    expect(fired.unauthenticated).toBe(1);
  });

  it("ignores 401 from /auth (no session yet, expired link)", async () => {
    expect((await run(json(401, errorBody("UNAUTHENTICATED")), "/api/v1/auth/session")).fired.unauthenticated).toBe(0);
    expect((await run(json(401, errorBody("UNAUTHENTICATED")), "/api/v1/auth/email-link/verify")).fired.unauthenticated).toBe(0);
  });
});
