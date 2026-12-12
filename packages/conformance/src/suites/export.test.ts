// Export: access, plan feature, columns, order, limit, CSV encoding and validation (docs/protocol.md, «Выгрузка»).
import { describe, expect, it } from "vitest";
import type { Schemas } from "@nextcupfree/sdk";
import {
  Actor,
  advance,
  exampleProgram,
  instant,
  loc,
  parseCsv,
  rawExport,
  refusal,
  scanIn,
  skipIfNotImplemented,
  wallTime,
  world,
  type World,
} from "../support.ts";

type ExportInput = Schemas["ExportInput"];
type ExportOptions = Omit<ExportInput, "format">;

const day = 86400;
/** The same device scanning the same register within 60 s is deduplicated. */
const afterDedupe = 61;
const bom = [0xef, 0xbb, 0xbf];

/** A world whose business A has the plan feature `export`. */
const paid = () => world(exampleProgram({ welcome: 1 }), { planA: { features: ["export"] } });

/** Rows of a JSON export as objects keyed by column name. */
async function exportObjects(w: World, input: ExportOptions) {
  const result = await w.ownerA.client.reports.exportJson(input);
  const names = result.columns.map((c) => c.name);
  return { ...result, objects: result.rows.map((row) => Object.fromEntries(names.map((n, i) => [n, row[i]])) as Record<string, unknown>) };
}

describe("export", () => {
  it("is run by the Owner only", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await paid();
      await w.ownerA.client.reports.exportJson({ dataset: "scans" });
      expect(await refusal(ctx, () => w.cashierA.client.reports.exportJson({ dataset: "scans" }))).toMatchObject({ code: "FORBIDDEN", status: 403 });
      expect(await refusal(ctx, () => new Actor("anonymous").client.reports.exportJson({ dataset: "scans" }))).toMatchObject({ code: "UNAUTHENTICATED", status: 401 });
    }));

  it("needs the plan feature export", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await world();
      const err = await refusal(ctx, () => w.ownerA.client.reports.exportCsv({ dataset: "scans" }));
      expect(err).toMatchObject({ code: "FEATURE_NOT_IN_PLAN", status: 403, details: { feature: "export" } });
      // the feature is checked before the input
      const bad = await refusal(ctx, () => w.ownerA.client.reports.exportJson({ dataset: "scans", fields: ["nope"] }));
      expect(bad).toMatchObject({ code: "FEATURE_NOT_IN_PLAN" });
    }));

  it("exports every non-attrs field in table order, ordered by createdAt", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await paid();
      const customerId = await scanIn(w.a, w.guest);
      await advance(1);
      await w.ownerA.client.commands.accrualCreate({ customerId, programId: w.a.programId, counter: "stamps", amount: 2, registerId: loc(w.a, 0).registerId });
      const r = await exportObjects(w, { dataset: "operations" });
      expect(r.columns).toEqual([
        { name: "id", type: "string" },
        { name: "kind", type: "string" },
        { name: "customerId", type: "string" },
        { name: "programId", type: "string" },
        { name: "counter", type: "string" },
        { name: "amount", type: "number" },
        { name: "receiptAmount", type: "number" },
        { name: "staffId", type: "string" },
        { name: "registerId", type: "string" },
        { name: "locationId", type: "string" },
        { name: "createdAt", type: "time" },
      ]);
      expect(r.objects.map((o) => o["kind"])).toEqual(["welcome", "accrual"]);
      expect(r.objects[1]).toMatchObject({ customerId, amount: 2, counter: "stamps", registerId: loc(w.a, 0).registerId, locationId: loc(w.a, 0).locationId });
      expect(String(r.objects[1]?.["id"])).toMatch(/^op_/);
      expect(instant(r.objects[1]?.["createdAt"])).toBeGreaterThan(instant(r.objects[0]?.["createdAt"]));
      expect(r.truncated).toBe(false);

      const customers = await w.ownerA.client.reports.exportJson({ dataset: "customers" });
      expect(customers.columns.map((c) => c.name)).toEqual(["id", "marker", "pushReady", "marketingConsent", "lastSeenAt", "createdAt"]);
    }));

  it("exports the listed fields, attrs paths included", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await paid();
      const noted = await scanIn(w.a, w.guest);
      await advance(1);
      const plain = await scanIn(w.a, new Actor("plain"));
      await w.ownerA.client.entities.patchAttrs("customer", noted, { scope: "owner", patch: { note: "без сахара" } });
      const r = await w.ownerA.client.reports.exportJson({ dataset: "customers", fields: ["id", "attrs.owner.note"] });
      expect(r.columns).toEqual([
        { name: "id", type: "string" },
        { name: "attrs.owner.note", type: "json" },
      ]);
      expect(r.rows).toEqual([
        [noted, "без сахара"],
        [plain, null],
      ]);
    }));

  it("applies filters, the requested order before createdAt, and the business filter", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await paid();
      const first = await scanIn(w.a, w.guest);
      await advance(1);
      const second = await scanIn(w.a, new Actor("second"));
      await advance(1);
      await w.ownerA.client.commands.accrualCreate({ customerId: first, programId: w.a.programId, counter: "stamps", amount: 1, registerId: loc(w.a, 0).registerId });
      await scanIn(w.b, new Actor("other business"));

      const byKind = await exportObjects(w, { dataset: "operations", fields: ["kind", "customerId"], order: [{ field: "kind", dir: "desc" }] });
      expect(byKind.rows).toEqual([
        ["welcome", first],
        ["welcome", second],
        ["accrual", first],
      ]);

      await advance(2 * day);
      await scanIn(w.a, new Actor("recent"));
      const recent = await w.ownerA.client.reports.exportJson({ dataset: "scans", fields: ["id"], filters: [{ field: "createdAt", op: "gte", value: "-1d" }] });
      expect(recent.rows).toHaveLength(1);
    }));

  it("cuts at limit and reports truncation in JSON", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await paid();
      for (let i = 0; i < 3; i++) {
        if (i > 0) await advance(afterDedupe);
        await scanIn(w.a, w.guest);
      }
      const cut = await w.ownerA.client.reports.exportJson({ dataset: "scans", fields: ["id"], limit: 2 });
      expect(cut.rows).toHaveLength(2);
      expect(cut.truncated).toBe(true);
      const whole = await w.ownerA.client.reports.exportJson({ dataset: "scans", fields: ["id"], limit: 3 });
      expect(whole.truncated).toBe(false);
    }));

  it("keeps the rows of a deleted guest but drops the Customer", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await paid();
      const leaving = new Actor("leaving");
      await scanIn(w.a, leaving);
      await scanIn(w.a, w.guest);
      await leaving.client.guest.deleteData();
      expect((await w.ownerA.client.reports.exportJson({ dataset: "customers" })).rows).toHaveLength(1);
      expect((await w.ownerA.client.reports.exportJson({ dataset: "scans" })).rows).toHaveLength(2);
    }));

  it("writes CSV with a BOM, a header and CRLF, comma by default", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await paid();
      await scanIn(w.a, w.guest, 1);
      const r = await rawExport(ctx, w.ownerA, { dataset: "scans", fields: ["registerId", "locationId"], format: "csv" });
      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toMatch(/^text\/csv/);
      expect(r.headers.get("content-disposition")).toMatch(/attachment; filename="scans\.csv"/);
      expect(r.headers.get("cache-control")).toBe("no-store");
      expect([...r.bytes.slice(0, 3)]).toEqual(bom);
      expect(r.text.slice(1)).toBe(`registerId,locationId\r\n${loc(w.a, 1).registerId},${loc(w.a, 1).locationId}\r\n`);
      // the SDK returns the same records (its text() drops the BOM)
      const viaSdk = await w.ownerA.client.reports.exportCsv({ dataset: "scans", fields: ["registerId", "locationId"] });
      expect(parseCsv(viaSdk.replace(/^\uFEFF/, ""))).toEqual(parseCsv(r.text.slice(1)));
    }));

  it("quotes, escapes formulas and writes local time with a semicolon", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await paid();
      const texts = ["a;b", 'say "hi"', "=1+1", " lead", 5];
      for (const text of texts) {
        await w.ownerA.client.entities.create("x-note", { attrs: { owner: { text } } });
        await advance(1);
      }
      await w.ownerA.client.entities.create("x-note", { attrs: { owner: { other: true } } });
      const input = { dataset: "entities:x-note", fields: ["attrs.owner.text", "createdAt"], delimiter: ";", timeZone: "Europe/Moscow" } as const;
      const r = await rawExport(ctx, w.ownerA, { ...input, format: "csv" });
      expect(r.status).toBe(200);
      expect(r.headers.get("content-disposition")).toMatch(/filename="x-note\.csv"/);
      const lines = r.text.slice(1).split("\r\n");
      expect(lines[0]).toBe("attrs.owner.text;createdAt");
      expect(lines.slice(1, 7).map((l) => l.slice(0, l.lastIndexOf(";")))).toEqual(['"a;b"', '"say ""hi"""', "'=1+1", '" lead"', "5", ""]);

      const json = await w.ownerA.client.reports.exportJson({ dataset: "entities:x-note", fields: ["createdAt"] });
      const records = parseCsv(r.text.slice(1), ";");
      expect(records.slice(1).map((rec) => rec[1])).toEqual(json.rows.map((row) => wallTime(instant(row[0]), "Europe/Moscow")));
      expect(records.slice(1).map((rec) => rec[0])).toEqual(["a;b", 'say "hi"', "'=1+1", " lead", "5", ""]);
    }));

  it("never changes number cells", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await paid();
      const customerId = await scanIn(w.a, w.guest);
      await w.ownerA.client.commands.operationAdjust({ customerId, programId: w.a.programId, counter: "stamps", amount: -1, reason: "ошибка кассира" });
      const csv = await w.ownerA.client.reports.exportCsv({ dataset: "operations", fields: ["kind", "amount"], filters: [{ field: "kind", op: "eq", value: "adjustment" }] });
      expect(parseCsv(csv.replace(/^\uFEFF/, ""))).toEqual([
        ["kind", "amount"],
        ["adjustment", "-1"],
      ]);
    }));

  const invalid: Array<[string, Record<string, unknown>, string]> = [
    ["an unknown dataset", { dataset: "orders" }, "dataset"],
    ["an unknown field", { dataset: "scans", fields: ["amount"] }, "fields.0"],
    ["a repeated field", { dataset: "scans", fields: ["id", "id"] }, "fields.1"],
    ["an empty field list", { dataset: "scans", fields: [] }, "fields"],
    ["locationId outside its datasets", { dataset: "notifications", fields: ["locationId"] }, "fields.0"],
    ["an unknown filter field", { dataset: "scans", filters: [{ field: "amount", op: "gt", value: 1 }] }, "filters.0"],
    ["order by a column that is not exported", { dataset: "scans", fields: ["id"], order: [{ field: "createdAt" }] }, "order.0"],
    ["a limit above queryMaxRows", { dataset: "scans", limit: 10001 }, "limit"],
    ["an unknown format", { dataset: "scans", format: "xml" }, "format"],
    ["an unknown delimiter", { dataset: "scans", format: "csv", delimiter: "|" }, "delimiter"],
    ["an unknown time zone", { dataset: "scans", format: "csv", timeZone: "Mars/Olympus" }, "timeZone"],
    ["an unknown field before an unknown time zone", { dataset: "scans", fields: ["amount"], format: "csv", timeZone: "Mars/Olympus" }, "fields.0"],
  ];

  it.for(invalid)("refuses %s", async ([, input, field], ctx) => {
    const w = await paid();
    const body = { format: "json", ...input };
    const r = await rawExport(ctx, w.ownerA, body);
    expect(r.status).toBe(400);
    expect(JSON.parse(r.text)).toMatchObject({ error: { code: "VALIDATION_FAILED", details: { field } } });
  });

  it("exports Feedback without the note, and the reasons of one Feedback in a stable order", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const w = await paid();
      const customerId = await scanIn(w.a, w.guest);
      const { id } = await w.guest.client.guest.sendFeedback(customerId, { rating: 2, text: "=1+1", reasons: ["speed", "service", "price"] });
      await w.ownerA.client.entities.update("feedback", id, { note: "Секрет" });
      const csv = await rawExport(ctx, w.ownerA, { dataset: "feedback", format: "csv" });
      expect(csv.text).not.toContain("Секрет");
      const [header, row] = parseCsv(csv.text.slice(1));
      expect(header).toEqual(["id", "customerId", "locationId", "staffId", "rating", "text", "readAt", "resolvedAt", "createdAt"]);
      expect(row?.slice(0, 6)).toEqual([id, customerId, loc(w.a, 0).locationId, "", "2", "'=1+1"]);

      const reasons = await exportObjects(w, { dataset: "feedbackReasons" });
      expect(reasons.columns.map((c) => c.name)).toEqual(["id", "customerId", "locationId", "staffId", "reason", "rating", "createdAt"]);
      expect(reasons.objects.map((o) => [o["id"], o["reason"], o["rating"]])).toEqual([[id, "price", 2], [id, "service", 2], [id, "speed", 2]]);
    }));
});
