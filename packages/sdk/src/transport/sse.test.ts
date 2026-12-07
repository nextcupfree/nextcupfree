import { describe, expect, it } from "vitest";
import { ProtocolError } from "./http.ts";
import { type ServerEvent, subscribe } from "./sse.ts";
import { fakeFetch, header, json, sse } from "./test-helpers.ts";

const url = "http://server.test/api/v1/registers/reg_1/events";

async function take(it: AsyncIterable<ServerEvent>, n: number): Promise<ServerEvent[]> {
  const out: ServerEvent[] = [];
  for await (const ev of it) {
    out.push(ev);
    if (out.length === n) break;
  }
  return out;
}

describe("subscribe", () => {
  it("parses events, ignores comments and joins multi-line data", async () => {
    const f = fakeFetch([
      sse([": ping\n\n", "id: 1\nevent: scan.created\ndata: {\"a\":\n", "data: 1}\n\n", "id: 2\nevent: accrual.created\ndata: {}\n\n"]),
    ]);
    const evs = await take(subscribe(url, { fetch: f.fetch }), 2);
    expect(evs).toEqual([
      { id: "1", type: "scan.created", data: { a: 1 } },
      { id: "2", type: "accrual.created", data: {} },
    ]);
    expect(header(f.calls[0], "Accept")).toBe("text/event-stream");
    expect(header(f.calls[0], "Last-Event-ID")).toBeNull();
  });

  it("handles frames split across chunks and CRLF", async () => {
    const f = fakeFetch([sse(["id: 5\r\nev", "ent: scan.created\r\ndata: {\"x\"", ":2}\r\n\r\n"])]);
    expect(await take(subscribe(url, { fetch: f.fetch }), 1)).toEqual([{ id: "5", type: "scan.created", data: { x: 2 } }]);
  });

  it("reconnects with Last-Event-ID and drops duplicates", async () => {
    const f = fakeFetch([
      sse(["id: 1\nevent: a\ndata: 1\n\n", "id: 2\nevent: a\ndata: 2\n\n"]),
      sse(["id: 1\nevent: a\ndata: 1\n\n", "id: 2\nevent: a\ndata: 2\n\n", "id: 3\nevent: a\ndata: 3\n\n"]),
    ]);
    const evs = await take(subscribe(url, { fetch: f.fetch, reconnectDelayMs: 0 }), 3);
    expect(evs.map((e) => e.id)).toEqual(["1", "2", "3"]);
    expect(header(f.calls[1], "Last-Event-ID")).toBe("2");
  });

  it("reconnects after a network error", async () => {
    const f = fakeFetch([new TypeError("offline"), sse(["id: 9\nevent: a\ndata: 9\n\n"])]);
    expect((await take(subscribe(url, { fetch: f.fetch, reconnectDelayMs: 0, lastEventId: "8" }), 1))[0]?.id).toBe("9");
    expect(header(f.calls[0], "Last-Event-ID")).toBe("8");
    expect(header(f.calls[1], "Last-Event-ID")).toBe("8");
  });

  it("reports when the stream is open and when it reconnects", async () => {
    const states: string[] = [];
    const f = fakeFetch([new TypeError("offline"), sse(["id: 1\nevent: a\ndata: 1\n\n"]), sse(["id: 2\nevent: a\ndata: 2\n\n"])]);
    const evs = await take(subscribe(url, { fetch: f.fetch, reconnectDelayMs: 0, onConnection: (state) => states.push(state) }), 2);
    expect(evs.map((e) => e.id)).toEqual(["1", "2"]);
    expect(states).toEqual(["reconnecting", "open", "reconnecting", "open"]);
  });

  it("stops on a protocol error without reconnecting", async () => {
    const f = fakeFetch([json(403, { error: { code: "FORBIDDEN", message: "no" } })]);
    const err = await take(subscribe(url, { fetch: f.fetch, reconnectDelayMs: 0 }), 1).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProtocolError);
    expect(err).toMatchObject({ code: "FORBIDDEN", status: 403 });
    expect(f.calls).toHaveLength(1);
  });

  it("ends when the signal aborts", async () => {
    const ctrl = new AbortController();
    const f = fakeFetch([
      (call) => {
        const body = new ReadableStream<Uint8Array>({
          start(c) {
            c.enqueue(new TextEncoder().encode("id: 1\nevent: a\ndata: 1\n\n"));
            call.init.signal?.addEventListener("abort", () => c.error(new DOMException("aborted", "AbortError")));
          },
        });
        return new Response(body, { status: 200 });
      },
    ]);
    const seen: string[] = [];
    for await (const ev of subscribe(url, { fetch: f.fetch, signal: ctrl.signal })) {
      seen.push(ev.id);
      ctrl.abort();
    }
    expect(seen).toEqual(["1"]);
    expect(f.calls).toHaveLength(1);
  });
});
