import type { Transport } from "../transport/http.ts";
import { type ServerEvent, subscribe, type SubscribeOptions } from "../transport/sse.ts";

export type EventsOptions = Pick<SubscribeOptions, "lastEventId" | "signal" | "onConnection">;

/** What every resource group needs: the transport and stream settings. */
export type Context = {
  t: Transport;
  reconnectDelayMs: number | undefined;
};

export const enc = encodeURIComponent;

/** Opens an SSE stream with the transport's fetch and headers (the locale as of opening). */
export function stream<E extends ServerEvent>(ctx: Context, path: string, o: EventsOptions): AsyncGenerator<E> {
  const sub: SubscribeOptions = { fetch: ctx.t.fetch, headers: ctx.t.requestHeaders(), ...o };
  if (ctx.reconnectDelayMs !== undefined) sub.reconnectDelayMs = ctx.reconnectDelayMs;
  return subscribe(ctx.t.url(path), sub) as AsyncGenerator<E>;
}
