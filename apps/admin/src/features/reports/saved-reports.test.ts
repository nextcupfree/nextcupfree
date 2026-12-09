import type { ReportDefinition } from "@nextcupfree/reports";
import { describe, expect, it } from "vitest";
import { errorBody, fakeServer } from "../../test-utils.tsx";
import { createSavedReport, deleteSavedReport, loadSavedReports, ownerAttrsOf, parseSavedReport, updateSavedReport } from "./saved-reports.ts";

const report = { v: 1, query: { dataset: "scans", dimensions: ["locationId"] }, view: { type: "bar", x: "locationId", y: "count" } };
const entity = (id: string, owner: unknown, createdAt = "2026-12-01T09:00:00Z") => ({ id, attrs: { owner }, createdAt });

describe("saved reports", () => {
  it("parses an x-report into a definition", () => {
    expect(parseSavedReport(entity("ent_1", { title: "По точкам", report }))).toEqual({
      id: "ent_1",
      createdAt: "2026-12-01T09:00:00Z",
      title: "По точкам",
      definition: { id: "ent_1", title: { ru: "По точкам", en: "По точкам" }, query: report.query, view: report.view },
    });
  });

  it("marks records it cannot show", () => {
    const bad = [
      entity("ent_1", { title: "x" }),
      entity("ent_2", { title: "x", report: { ...report, v: 2 } }),
      entity("ent_3", { title: "x", report: { ...report, view: { type: "pie" } } }),
      entity("ent_4", { title: "x", report: { ...report, query: { measures: ["count"] } } }),
      entity("ent_5", { title: "", report }),
      { id: "ent_6", attrs: {}, createdAt: "2026-12-01T09:00:00Z" },
    ];
    for (const e of bad) expect(parseSavedReport(e), e.id).toEqual({ id: e.id, createdAt: e.createdAt, invalid: true, ...(e.id === "ent_6" || e.id === "ent_5" ? {} : { title: "x" }) });
  });

  it("loads every record ordered by createdAt", async () => {
    const s = fakeServer({
      "GET /entities/x-report": () => ({
        body: { items: [entity("ent_2", { title: "B", report }, "2026-12-02T00:00:00Z"), entity("ent_1", { title: "A", report }, "2026-12-01T00:00:00Z")] },
      }),
    });
    expect((await loadSavedReports(s.client)).map((r) => r.id)).toEqual(["ent_1", "ent_2"]);
  });

  it("creates, patches and deletes with the given keys", async () => {
    const s = fakeServer({
      "POST /entities/x-report": (call) => ({ status: 201, body: { id: "ent_1", ...(call.body as object), createdAt: "2026-12-01T09:00:00Z" } }),
      "PATCH /entities/x-report/ent_1/attrs": () => ({ body: { id: "ent_1", attrs: {}, createdAt: "2026-12-01T09:00:00Z" } }),
      "DELETE /entities/x-report/ent_1": () => ({ status: 204 }),
    });
    const def = { id: "builder", title: { ru: "А", en: "А" }, query: report.query, view: report.view } as ReportDefinition;
    await createSavedReport(s.client, "А", def, "k1");
    expect(s.find("POST /entities/x-report")[0]?.body).toEqual({ attrs: { owner: { title: "А", report } } });
    expect(s.find("POST /entities/x-report")[0]?.headers.get("Idempotency-Key")).toBe("k1");

    const previous = ownerAttrsOf("А", def);
    await updateSavedReport(s.client, "ent_1", previous, "Б", { ...def, query: { dataset: "scans" }, view: { type: "number", y: "count" } }, "k2");
    const patch = s.find("PATCH /entities/x-report/ent_1/attrs")[0];
    expect(patch?.body).toEqual({ scope: "owner", patch: { title: "Б", report: { query: { dimensions: null }, view: { type: "number", x: null } } } });
    expect(patch?.headers.get("Idempotency-Key")).toBe("k2");

    await deleteSavedReport(s.client, "ent_1", "k3");
    expect(s.find("DELETE /entities/x-report/ent_1")[0]?.headers.get("Idempotency-Key")).toBe("k3");
  });

  it("passes server errors on", async () => {
    const s = fakeServer({ "POST /entities/x-report": () => ({ status: 403, body: errorBody("QUOTA_EXCEEDED", { quota: "attrs.maxBytes", limit: 4096 }) }) });
    await expect(createSavedReport(s.client, "А", { id: "b", title: { ru: "А", en: "А" }, query: { dataset: "scans" }, view: { type: "number" } }, "k")).rejects.toMatchObject({
      code: "QUOTA_EXCEEDED",
    });
  });
});
