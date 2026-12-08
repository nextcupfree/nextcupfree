import { type Handlers, ok } from "../platform/http.ts";
import type { S } from "../store/store.ts";
import { ownerOf } from "../services/access.ts";
import { query } from "../services/reports.ts";

export const reportHandlers: Handlers = {
  runQuery: (ctx) => ok(query(ctx.app, ownerOf(ctx), ctx.body as S["Query"])),
};
