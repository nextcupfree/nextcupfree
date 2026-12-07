import type { Context } from "./context.ts";
import type { Body, Ok, Schemas } from "./types.ts";

type ExportOptions = Omit<Schemas["ExportInput"], "format">;

/** Report language: `/query` and `/export` (read-only, no Idempotency-Key needed). */
export function reports({ t }: Context) {
  return {
    query: (input: Body<"runQuery">): Promise<Ok<"runQuery">> => t.request("POST", "/query", { body: input }),
    /** Export as CSV text. */
    exportCsv: (input: ExportOptions): Promise<string> =>
      t.request("POST", "/export", { body: { ...input, format: "csv" }, responseType: "text" }),
    /** Export as a result table. */
    exportJson: (input: ExportOptions): Promise<Schemas["QueryResult"]> =>
      t.request("POST", "/export", { body: { ...input, format: "json" } }),
  };
}
