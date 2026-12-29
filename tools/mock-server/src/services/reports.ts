// Report queries (`POST /query`): rows of a dataset for the caller's business, filtered and aggregated.
import type { App } from "../app.ts";
import { checkExport, type Delimiter, exportFileName, selectRows, toCsv } from "../models/export.ts";
import { effectivePlan, hasFeature } from "../models/plan.ts";
import { checkQuery, customKindOf, datasetFields, queryMaxRows, runQuery, type Row } from "../models/report-query.ts";
import { featureNotInPlan, invalid } from "../platform/errors.ts";
import { logger } from "../platform/log.ts";
import type { S } from "../store/store.ts";
import type { StaffCaller } from "./access.ts";
import { applyFilters } from "./filter.ts";
import { feedbackOf } from "./feedback.ts";
import { packEntryRows } from "./packs.ts";
import { feedback, operation, redemption, staffCustomer } from "./views.ts";

const log = logger("reports");
const iso = (ms: number) => new Date(ms).toISOString();
const relative = /^-\d+[hdwmy]$/;

/** Rows of a dataset for one business, shaped like the dataset fields of docs/protocol.md. */
function rowsOf(app: App, businessId: string, dataset: string): Row[] {
  const { store } = app;
  /** The current Location of a Register (archived ones included); null without a Register. */
  const locationOf = (registerId: unknown): string | null =>
    typeof registerId === "string" ? (store.registers.get(registerId)?.locationId ?? null) : null;
  const withLocation = (row: Row): Row => ({ ...row, locationId: locationOf(row["registerId"]) });
  const ofBusiness = <T extends { businessId: string }>(items: Iterable<T>) => [...items].filter((x) => x.businessId === businessId);
  const kind = customKindOf(dataset);
  if (kind !== undefined) {
    return ofBusiness(store.custom.values())
      .filter((c) => c.kind === kind)
      .map((c) => ({ id: c.id, attrs: c.attrs, createdAt: iso(c.createdAt), updatedAt: iso(c.updatedAt) }));
  }
  switch (dataset) {
    case "customers":
      return ofBusiness(store.customers.values()).map((c) => staffCustomer(app, c, "owner") as Row);
    case "operations":
      return ofBusiness(store.operations.values()).map((o) => withLocation(operation(o) as Row));
    case "scans":
      return ofBusiness(store.scans.values()).map((s) => withLocation({ id: s.id, customerId: s.customerId, registerId: s.registerId, createdAt: iso(s.scannedAt) }));
    case "redemptions":
      return ofBusiness(store.redemptions.values()).map((r) => {
        const view = redemption(r);
        return withLocation({ ...view, createdAt: view.requestedAt } as Row);
      });
    case "notifications":
      return store.notifications
        .filter((n) => n.businessId === businessId)
        .map((n) => {
          const row: Row = { id: n.id, kind: n.payload.kind, createdAt: iso(n.sentAt) };
          if (n.customerId !== undefined) row["customerId"] = n.customerId;
          if (n.broadcastId !== undefined) row["broadcastId"] = n.broadcastId;
          return row;
        });
    // Feedback keeps its own Location (no Register); the Owner's note is not in reports.
    case "feedback":
      return feedbackOf(app, businessId).map((f) => {
        const { note: _note, reasons: _reasons, ...row } = feedback(f);
        return row as Row;
      });
    case "packEntries":
      return packEntryRows(app, businessId).map((e) => withLocation(e as Row));
    case "feedbackReasons":
      return feedbackOf(app, businessId).flatMap((f) => {
        const { id, customerId, locationId, staffId, rating, createdAt, reasons = [] } = feedback(f);
        return reasons.map((reason) => ({ id, customerId, locationId, staffId, reason, rating, createdAt }));
      });
    default:
      return [];
  }
}

/** Absolute time values become ISO strings so they compare with the ISO times of rows; relative ones stay. */
function normalizeTime(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeTime);
  if (typeof value !== "string" || relative.test(value)) return value;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? value : iso(ms);
}

function normalizeFilters(dataset: string, filters: S["QueryFilter"][]): S["QueryFilter"][] {
  const fields = datasetFields(dataset)?.fields ?? {};
  return filters.map((f) => (fields[f.field] === "time" && "value" in f ? { ...f, value: normalizeTime(f.value) } : f));
}

export function query(app: App, caller: StaffCaller, q: S["Query"]): S["QueryResult"] {
  const problem = checkQuery(q);
  if (problem) {
    log.debug("query refused", { dataset: q.dataset, field: problem.field });
    throw invalid(problem.field, problem.message);
  }
  const rows = applyFilters(app, rowsOf(app, caller.business.id, q.dataset), normalizeFilters(q.dataset, q.filters ?? []));
  const result = runQuery(rows, q, queryMaxRows);
  log.debug("query", { dataset: q.dataset, dimensions: q.dimensions?.length ?? 0, filters: q.filters?.length ?? 0, rows: result.rows.length, truncated: result.truncated });
  return result;
}

const featureExport = "export";

export type ExportOutput = { json: S["QueryResult"] } | { csv: string; fileName: string };

/** `POST /export`: the plan feature first, then the input, then the rows (docs/protocol.md «Выгрузка»). */
export function exportRows(app: App, caller: StaffCaller, input: S["ExportInput"]): ExportOutput {
  if (!hasFeature(effectivePlan(caller.business, app.clock.now()), featureExport)) {
    log.debug("export refused", { reason: "feature" });
    throw featureNotInPlan(featureExport);
  }
  const problem = checkExport(input, queryMaxRows);
  if (problem) {
    log.debug("export refused", { reason: `validation:${problem.field}` });
    throw invalid(problem.field, problem.message);
  }
  const rows = applyFilters(app, rowsOf(app, caller.business.id, input.dataset), normalizeFilters(input.dataset, input.filters ?? []));
  const result = selectRows(rows, input, queryMaxRows);
  log.debug("export", { dataset: input.dataset, format: input.format, fields: result.columns.length, filters: input.filters?.length ?? 0, rows: result.rows.length, truncated: result.truncated });
  if (input.format === "json") return { json: result };
  const delimiter: Delimiter = input.delimiter ?? ",";
  return { csv: toCsv(result, { delimiter, timeZone: input.timeZone ?? "UTC" }), fileName: exportFileName(input.dataset) };
}
