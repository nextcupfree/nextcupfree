import { type Handlers, ok } from "../platform/http.ts";
import type { S } from "../store/store.ts";
import { staffOf } from "../services/access.ts";
import { accrue } from "../services/accrual.ts";

export const commandHandlers: Handlers = {
  accrualCreate: (ctx) => ok(accrue(ctx.app, staffOf(ctx), ctx.body as S["AccrualCreateInput"])),
};
