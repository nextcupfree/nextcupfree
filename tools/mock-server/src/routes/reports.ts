import { type Handlers, ok } from "../platform/http.ts";
import type { S } from "../store/store.ts";
import { ownerOf } from "../services/access.ts";
import { exportRows, query } from "../services/reports.ts";
import { results } from "../services/surveys.ts";

export const reportHandlers: Handlers = {
  getSurveyResults: (ctx) => ok(results(ctx.app, ownerOf(ctx), ctx.params["surveyId"] ?? "")),
  runQuery: (ctx) => ok(query(ctx.app, ownerOf(ctx), ctx.body as S["Query"])),
  runExport: (ctx) => {
    const out = exportRows(ctx.app, ownerOf(ctx), ctx.body as S["ExportInput"]);
    if ("json" in out) return ok(out.json);
    return {
      status: 200,
      text: out.csv,
      contentType: "text/csv; charset=utf-8",
      headers: { "Content-Disposition": `attachment; filename="${out.fileName}"`, "Cache-Control": "no-store" },
    };
  },
};
