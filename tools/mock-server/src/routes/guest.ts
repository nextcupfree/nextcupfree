import { type Handlers } from "../platform/http.ts";
import type { S } from "../store/store.ts";
import { maybeDevice } from "../services/access.ts";
import { guestScan } from "../services/scan.ts";

export const guestHandlers: Handlers = {
  guestScan: (ctx) => {
    const { result, cookies } = guestScan(ctx.app, maybeDevice(ctx), (ctx.body as S["GuestScanInput"]).registerCode, ctx.secure);
    return { status: 200, body: result, cookies };
  },
};
