import { registerChannel } from "../events/hub.ts";
import { sseStream } from "../events/sse.ts";
import { type Handlers, ok } from "../platform/http.ts";
import { registerFor, staffOf } from "../services/access.ts";
import { lookup } from "../services/guest.ts";
import { feedScan } from "../services/views.ts";
import type { S } from "../store/store.ts";

const feedWindowMs = 30 * 60 * 1000;

export const registerHandlers: Handlers = {
  listRegisterScans: (ctx) => {
    const caller = staffOf(ctx);
    const register = registerFor(ctx.app, caller, ctx.params["registerId"] ?? "");
    let from = ctx.app.clock.now() - feedWindowMs;
    const since = ctx.query["since"] as string | undefined;
    if (since !== undefined) from = Math.max(from, Date.parse(since));
    const items = [...ctx.app.store.scans.values()]
      .filter((s) => s.registerId === register.id && s.scannedAt > from && ctx.app.store.customers.has(s.customerId))
      .sort((a, b) => b.scannedAt - a.scannedAt)
      .map((s) => feedScan(ctx.app, s, caller.viewer));
    return ok({ items });
  },
  lookupCustomer: (ctx) => ok(lookup(ctx.app, staffOf(ctx), ctx.params["registerId"] ?? "", (ctx.body as S["LookupInput"]).guestCode)),
  streamRegisterEvents: (ctx) => {
    const caller = staffOf(ctx);
    const register = registerFor(ctx.app, caller, ctx.params["registerId"] ?? "");
    const last = ctx.req.headers["last-event-id"];
    return sseStream(ctx.app.hub, registerChannel(register.id), Array.isArray(last) ? last[0] : last);
  },
};
