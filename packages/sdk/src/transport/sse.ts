import { ProtocolError, toError } from "./http.ts";

/** One Server-Sent Event with parsed JSON data. */
export type ServerEvent<T = unknown> = { id: string; type: string; data: T };

export type SubscribeOptions = {
  fetch?: typeof fetch;
  headers?: Record<string, string>;
  /** Resume after this event id. */
  lastEventId?: string;
  /** Delay before reconnecting (default 1000 ms). */
  reconnectDelayMs?: number;
  signal?: AbortSignal;
  /**
   * Connection state for a live indicator: `open` when a response stream starts,
   * `reconnecting` before every retry after a network error, 5xx or dropped stream.
   */
  onConnection?: (state: "open" | "reconnecting") => void;
};

/** How many recent ids are remembered to drop replayed duplicates. */
const DEDUPE_WINDOW = 1000;

/**
 * Subscribes to an SSE endpoint as an async iterable. The stream reconnects
 * after network errors or a closed connection, sending Last-Event-ID; the
 * server replays with overlap and duplicates are dropped by id. Protocol
 * errors (4xx) end the iteration with a ProtocolError.
 */
export async function* subscribe(url: string, opts: SubscribeOptions = {}): AsyncGenerator<ServerEvent> {
  const fetchImpl = opts.fetch ?? globalThis.fetch.bind(globalThis);
  const delay = opts.reconnectDelayMs ?? 1000;
  let lastId = opts.lastEventId;
  const seen = new Set<string>();
  const remember = (id: string) => {
    seen.add(id);
    if (seen.size > DEDUPE_WINDOW) seen.delete(seen.values().next().value as string);
  };

  while (!opts.signal?.aborted) {
    const headers: Record<string, string> = { Accept: "text/event-stream", ...opts.headers };
    if (lastId !== undefined) headers["Last-Event-ID"] = lastId;
    let res: Response;
    try {
      const init: RequestInit = { headers, credentials: "include", cache: "no-store" };
      if (opts.signal) init.signal = opts.signal;
      res = await fetchImpl(url, init);
    } catch {
      if (opts.signal?.aborted) return;
      opts.onConnection?.("reconnecting");
      await sleep(delay, opts.signal);
      continue;
    }
    // 4xx and 501 NOT_IMPLEMENTED are permanent: end the stream.
    if ((res.status >= 400 && res.status < 500) || res.status === 501) throw await toError(res);
    if (!res.ok || !res.body) {
      await res.body?.cancel();
      opts.onConnection?.("reconnecting");
      await sleep(delay, opts.signal);
      continue;
    }
    opts.onConnection?.("open");
    try {
      for await (const ev of parse(res.body)) {
        if (ev.id !== "") lastId = ev.id;
        if (ev.id !== "" && seen.has(ev.id)) continue;
        if (ev.id !== "") remember(ev.id);
        yield ev;
      }
    } catch (err) {
      if (opts.signal?.aborted) return;
      if (err instanceof ProtocolError) throw err;
      // Connection dropped: reconnect below.
    }
    if (opts.signal?.aborted) return;
    opts.onConnection?.("reconnecting");
    await sleep(delay, opts.signal);
  }
}

/** Parses an SSE byte stream into events (comments and retry ignored). */
async function* parse(body: ReadableStream<Uint8Array>): AsyncGenerator<ServerEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let id = "";
  let type = "message";
  let data: string[] = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      buf += decoder.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.search(/\r\n|\r|\n/)) >= 0) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + (buf.startsWith("\r\n", nl) ? 2 : 1));
        if (line === "") {
          if (data.length > 0) yield { id, type, data: decode(data.join("\n")) };
          type = "message";
          data = [];
          continue;
        }
        if (line.startsWith(":")) continue;
        const colon = line.indexOf(":");
        const field = colon < 0 ? line : line.slice(0, colon);
        let val = colon < 0 ? "" : line.slice(colon + 1);
        if (val.startsWith(" ")) val = val.slice(1);
        if (field === "id") id = val;
        else if (field === "event") type = val;
        else if (field === "data") data.push(val);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function decode(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(t);
      resolve();
    }, { once: true });
  });
}
