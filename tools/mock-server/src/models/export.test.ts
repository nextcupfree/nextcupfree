import { describe, expect, it } from "vitest";
import type { S } from "../store/store.ts";
import { checkExport, exportFileName, plainNumber, selectRows, toCsv } from "./export.ts";
import type { Row } from "./report-query.ts";

type ExportInput = S["ExportInput"];
const bom = "\uFEFF";

describe("checkExport", () => {
  const cases: Array<[string, ExportInput, string | undefined]> = [
    ["a plain export", { dataset: "scans", format: "csv" }, undefined],
    ["a full export", { dataset: "customers", format: "csv", fields: ["id", "attrs.owner.note", "createdAt"], filters: [{ field: "pushReady", op: "eq", value: true }], order: [{ field: "createdAt", dir: "desc" }], limit: 10, delimiter: ";", timeZone: "Europe/Moscow" }, undefined],
    ["locationId of operations", { dataset: "operations", format: "json", fields: ["locationId"], filters: [{ field: "locationId", op: "exists" }] }, undefined],
    ["order by a default column", { dataset: "scans", format: "json", order: [{ field: "registerId" }] }, undefined],
    ["an unknown dataset", { dataset: "orders", format: "json" }, "dataset"],
    ["an empty field list", { dataset: "scans", format: "json", fields: [] }, "fields"],
    ["an unknown field", { dataset: "scans", format: "json", fields: ["id", "amount"] }, "fields.1"],
    ["a repeated field", { dataset: "scans", format: "json", fields: ["id", "id"] }, "fields.1"],
    ["attrs on a dataset without attrs", { dataset: "scans", format: "json", fields: ["attrs.owner.x"] }, "fields.0"],
    ["locationId of notifications", { dataset: "notifications", format: "json", fields: ["locationId"] }, "fields.0"],
    ["an unknown filter field", { dataset: "scans", format: "json", filters: [{ field: "amount", op: "gt", value: 1 }] }, "filters.0"],
    ["a wrong filter operator", { dataset: "scans", format: "json", filters: [{ field: "customerId", op: "gt", value: "cus_x" }] }, "filters.0"],
    ["order by a column that is not exported", { dataset: "scans", format: "json", fields: ["id"], order: [{ field: "createdAt" }] }, "order.0"],
    ["a limit above the maximum", { dataset: "scans", format: "json", limit: 10001 }, "limit"],
    ["a limit below 1", { dataset: "scans", format: "json", limit: 0 }, "limit"],
    ["an unknown format", { dataset: "scans", format: "xml" as "csv" }, "format"],
    ["an unknown delimiter", { dataset: "scans", format: "csv", delimiter: "|" as ";" }, "delimiter"],
    ["an unknown time zone", { dataset: "scans", format: "csv", timeZone: "Mars/Olympus" }, "timeZone"],
    ["fields before the time zone", { dataset: "scans", format: "csv", fields: ["amount"], timeZone: "Mars/Olympus" }, "fields.0"],
    ["filters before order", { dataset: "scans", format: "csv", fields: ["id"], filters: [{ field: "x", op: "exists" }], order: [{ field: "createdAt" }] }, "filters.0"],
    ["limit before format", { dataset: "scans", format: "xml" as "csv", limit: 10001 }, "limit"],
  ];
  it.each(cases)("%s", (_, input, field) => {
    expect(checkExport(input, 10000)?.field).toBe(field);
  });
});

describe("selectRows", () => {
  const rows: Row[] = [
    { id: "scn_b", customerId: "cus_2", registerId: "reg_1", locationId: "loc_1", createdAt: "2026-12-09T10:00:00.000Z" },
    { id: "scn_a", customerId: "cus_1", registerId: "reg_2", locationId: null, createdAt: "2026-12-09T10:00:00.000Z" },
    { id: "scn_c", customerId: "cus_1", registerId: "reg_1", locationId: "loc_1", createdAt: "2026-12-08T10:00:00.000Z" },
  ];

  it("exports the default columns in table order, ordered by createdAt then id", () => {
    const r = selectRows(rows, { dataset: "scans", format: "json" }, 10000);
    expect(r.columns).toEqual([
      { name: "id", type: "string" },
      { name: "customerId", type: "string" },
      { name: "registerId", type: "string" },
      { name: "locationId", type: "string" },
      { name: "createdAt", type: "time" },
    ]);
    expect(r.rows.map((x) => x[0])).toEqual(["scn_c", "scn_a", "scn_b"]);
    expect(r.rows[1]).toEqual(["scn_a", "cus_1", "reg_2", null, "2026-12-09T10:00:00.000Z"]);
    expect(r.truncated).toBe(false);
  });

  it("puts the requested order first, null last in both directions", () => {
    const asc = selectRows(rows, { dataset: "scans", format: "json", fields: ["id", "locationId"], order: [{ field: "locationId" }] }, 10000);
    expect(asc.rows).toEqual([
      ["scn_c", "loc_1"],
      ["scn_b", "loc_1"],
      ["scn_a", null],
    ]);
    const desc = selectRows(rows, { dataset: "scans", format: "json", fields: ["id", "locationId"], order: [{ field: "locationId", dir: "desc" }] }, 10000);
    expect(desc.rows.map((x) => x[0])).toEqual(["scn_c", "scn_b", "scn_a"]);
  });

  it("picks attrs paths as json and leaves them out by default", () => {
    const customers: Row[] = [
      { id: "cus_1", marker: "🦊 47", pushReady: true, marketingConsent: true, lastSeenAt: null, createdAt: "2026-12-09T10:00:00.000Z", attrs: { owner: { note: { a: 1 } } } },
      { id: "cus_2", marker: "🐻 12", pushReady: false, marketingConsent: false, lastSeenAt: null, createdAt: "2026-12-09T11:00:00.000Z", attrs: {} },
    ];
    expect(selectRows(customers, { dataset: "customers", format: "json" }, 10000).columns.map((c) => c.name)).toEqual(["id", "marker", "pushReady", "marketingConsent", "lastSeenAt", "createdAt"]);
    const r = selectRows(customers, { dataset: "customers", format: "json", fields: ["attrs.owner.note", "id"] }, 10000);
    expect(r.columns).toEqual([
      { name: "attrs.owner.note", type: "json" },
      { name: "id", type: "string" },
    ]);
    expect(r.rows).toEqual([
      [{ a: 1 }, "cus_1"],
      [null, "cus_2"],
    ]);
  });

  it("cuts at limit and at the maximum", () => {
    expect(selectRows(rows, { dataset: "scans", format: "json", limit: 2 }, 10000)).toMatchObject({ truncated: true });
    expect(selectRows(rows, { dataset: "scans", format: "json", limit: 2 }, 10000).rows).toHaveLength(2);
    expect(selectRows(rows, { dataset: "scans", format: "json" }, 1).rows).toHaveLength(1);
    expect(selectRows(rows, { dataset: "scans", format: "json", limit: 3 }, 10000).truncated).toBe(false);
  });

  it("keeps the field table order of docs/protocol.md for redemptions", () => {
    expect(selectRows([], { dataset: "redemptions", format: "json" }, 10000).columns.map((c) => c.name)).toEqual([
      "id",
      "customerId",
      "programId",
      "kind",
      "rewardId",
      "counter",
      "status",
      "cost",
      "receiptAmount",
      "staffId",
      "registerId",
      "locationId",
      "requestedAt",
      "expiresAt",
      "confirmedAt",
      "createdAt",
    ]);
  });
});

describe("toCsv", () => {
  const columns: S["QueryResult"]["columns"] = [
    { name: "text", type: "string" },
    { name: "n", type: "number" },
    { name: "ok", type: "boolean" },
    { name: "at", type: "time" },
    { name: "attrs.owner.x", type: "json" },
  ];
  const csv = (rows: unknown[][], o: { delimiter?: "," | ";"; timeZone?: string } = {}) =>
    toCsv({ columns, rows, truncated: false }, { delimiter: o.delimiter ?? ",", timeZone: o.timeZone ?? "UTC" });

  it("starts with a BOM and a header, ends records with CRLF", () => {
    expect(csv([])).toBe(`${bom}text,n,ok,at,attrs.owner.x\r\n`);
    expect(csv([["a", 1, true, "2026-12-09T10:00:00.000Z", "x"]])).toBe(`${bom}text,n,ok,at,attrs.owner.x\r\na,1,true,2026-12-09 10:00:00,x\r\n`);
  });

  it("uses the delimiter and quotes cells that need it", () => {
    const out = csv([["a;b", 1, false, null, null], ['say "hi"', 2, null, null, null], [" lead", 3, null, null, null], ["trail ", 4, null, null, null], ["two\r\nlines", 5, null, null, null], ["a,b", 6, null, null, null]], { delimiter: ";" });
    expect(out.slice(1).split("\r\n").slice(1, 6)).toEqual(['"a;b";1;false;;', '"say ""hi""";2;;;', '" lead";3;;;', '"trail ";4;;;', '"two']);
    expect(out).toContain('"two\r\nlines";5;;;\r\n');
    expect(out).toContain("\r\na,b;6;;;\r\n");
  });

  it("escapes formulas in text cells, never in number cells", () => {
    const out = csv([["=1+1", -2, null, null, "+7"], ["@cmd", 0, null, null, null], ["-x", 1, null, null, null], ["\tx", 1, null, null, null]]);
    const lines = out.slice(1).split("\r\n");
    expect(lines[1]).toBe("'=1+1,-2,,,'+7");
    expect(lines[2]).toBe("'@cmd,0,,,");
    expect(lines[3]).toBe("'-x,1,,,");
    expect(lines[4]).toBe("'\tx,1,,,");
  });

  it("writes attrs strings as text and other attrs values as compact JSON", () => {
    const out = csv([["a", 1, null, null, { a: [1, "b"] }], ["b", 1, null, null, 5], ["c", 1, null, null, true]]);
    const lines = out.slice(1).split("\r\n");
    expect(lines[1]).toBe('a,1,,,"{""a"":[1,""b""]}"');
    expect(lines[2]).toBe("b,1,,,5");
    expect(lines[3]).toBe("c,1,,,true");
  });

  it("writes times in the time zone without an offset", () => {
    const out = csv([["a", 1, null, "2026-12-09T21:30:00.000Z", null]], { timeZone: "Europe/Moscow" });
    expect(out).toContain("a,1,,2026-12-10 00:30:00,");
    // DST switch day in Berlin: 2026-03-29 01:00 UTC is 03:00 CEST
    const berlin = csv([["a", 1, null, "2026-03-29T01:00:00.000Z", null]], { timeZone: "Europe/Berlin" });
    expect(berlin).toContain("a,1,,2026-03-29 03:00:00,");
  });
});

describe("plainNumber", () => {
  it("writes decimals with a dot and no exponent", () => {
    expect([1.5, -2, 0, 1e21, 1.25e-7, 0.1, 123456789012].map(plainNumber)).toEqual(["1.5", "-2", "0", "1000000000000000000000", "0.000000125", "0.1", "123456789012"]);
  });
});

describe("exportFileName", () => {
  it("names the file after the dataset", () => {
    expect(exportFileName("scans")).toBe("scans.csv");
    expect(exportFileName("entities:x-note")).toBe("x-note.csv");
  });
});
