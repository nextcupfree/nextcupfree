// Saved reports: `x-report` entities whose `attrs.owner` holds a title and a report (docs/protocol.md, «Сохранённые отчёты»).
import type { ReportDefinition, ReportView } from "@nextcupfree/reports";
import type { Client } from "@nextcupfree/sdk";
import { listAll } from "../../shared/entities.ts";
import type { Query } from "../../shared/types.ts";
import { mergePatchFor, titleMax } from "./builder-model.ts";

export const savedReportKind = "x-report";

/** `attrs.owner.report`, version 1. */
export type StoredReport = { v: 1; query: Query; view: ReportView };
export type OwnerAttrs = { title: string; report: StoredReport };

export type SavedReport = { id: string; createdAt: string; title: string; definition: ReportDefinition };
/** A record the admin cannot show (another format version, damaged data). */
export type BrokenReport = { id: string; createdAt: string; title?: string; invalid: true };
export type SavedEntry = SavedReport | BrokenReport;

type ReportEntity = { id: string; attrs?: Record<string, unknown> | undefined; createdAt: string };

const shownViews = new Set(["line", "bar", "table", "number"]);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validTitle(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "" && value.length <= titleMax;
}

export function isBroken(entry: SavedEntry): entry is BrokenReport {
  return "invalid" in entry;
}

export function parseSavedReport(entity: ReportEntity): SavedEntry {
  const owner = entity.attrs?.["owner"];
  const title = isObject(owner) && validTitle(owner["title"]) ? owner["title"] : undefined;
  const report = isObject(owner) ? owner["report"] : undefined;
  const query = isObject(report) ? report["query"] : undefined;
  const view = isObject(report) ? report["view"] : undefined;
  const valid =
    title !== undefined &&
    isObject(report) &&
    report["v"] === 1 &&
    isObject(query) &&
    typeof query["dataset"] === "string" &&
    isObject(view) &&
    typeof view["type"] === "string" &&
    shownViews.has(view["type"]);
  if (!valid) return { id: entity.id, createdAt: entity.createdAt, invalid: true, ...(title !== undefined ? { title } : {}) };
  return {
    id: entity.id,
    createdAt: entity.createdAt,
    title,
    definition: { id: entity.id, title: { ru: title, en: title }, query: query as Query, view: view as ReportView },
  };
}

/** The `attrs.owner` of a Saved report. */
export function ownerAttrsOf(title: string, def: ReportDefinition): OwnerAttrs {
  return { title: title.trim(), report: { v: 1, query: def.query, view: def.view } };
}

/** Every Saved report, oldest first. */
export async function loadSavedReports(sdk: Client): Promise<SavedEntry[]> {
  const { items } = await listAll<ReportEntity>(sdk, savedReportKind);
  return items.map(parseSavedReport).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

export async function loadSavedReport(sdk: Client, id: string): Promise<{ entry: SavedEntry; owner: unknown }> {
  const entity = (await sdk.entities.get(savedReportKind, id)) as ReportEntity;
  return { entry: parseSavedReport(entity), owner: entity.attrs?.["owner"] };
}

export async function createSavedReport(sdk: Client, title: string, def: ReportDefinition, idempotencyKey: string): Promise<SavedEntry> {
  const created = await sdk.entities.create(savedReportKind, { attrs: { owner: ownerAttrsOf(title, def) } }, { idempotencyKey });
  return parseSavedReport(created as ReportEntity);
}

/** One `PATCH …/attrs` of the owner scope with the merge patch from the stored `previous` value. */
export async function updateSavedReport(sdk: Client, id: string, previous: unknown, title: string, def: ReportDefinition, idempotencyKey: string): Promise<void> {
  const patch = mergePatchFor(previous, ownerAttrsOf(title, def)) as Record<string, unknown>;
  await sdk.entities.patchAttrs(savedReportKind, id, { scope: "owner", patch }, { idempotencyKey });
}

export async function deleteSavedReport(sdk: Client, id: string, idempotencyKey: string): Promise<void> {
  await sdk.entities.delete(savedReportKind, id, { idempotencyKey });
}
