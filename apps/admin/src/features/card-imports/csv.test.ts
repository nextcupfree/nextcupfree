import { describe, expect, it } from "vitest";
import { amountLimit, maxRows, parseCardImportCsv, resultCsv, sampleCsv } from "./csv.ts";

const ok = (text: string, limit = 10_000) => {
  const parsed = parseCardImportCsv(text, limit);
  if (!parsed.ok) throw new Error(`file error ${parsed.error}`);
  return parsed.rows;
};

describe("parseCardImportCsv", () => {
  it("reads `label;amount` with a header, a BOM and CRLF", () => {
    expect(ok("﻿label;amount\r\nКарта 101;4\r\nАнна;2\r\n")).toEqual([
      { n: 1, label: "Карта 101", amount: 4, errors: [] },
      { n: 2, label: "Анна", amount: 2, errors: [] },
    ]);
  });

  it("detects a comma and reads a file without a header", () => {
    expect(ok("Карта 7,3\nКарта 8,1\n")).toEqual([
      { n: 1, label: "Карта 7", amount: 3, errors: [] },
      { n: 2, label: "Карта 8", amount: 1, errors: [] },
    ]);
  });

  it("reads one column as the amount", () => {
    expect(ok("amount\n5\n\n6")).toEqual([
      { n: 1, amount: 5, errors: [] },
      { n: 2, amount: 6, errors: [] },
    ]);
  });

  it("follows RFC 4180 quotes", () => {
    expect(ok('"Иванов; Пётр";2\n"Карта ""Синяя""";1\n"две\nстроки";3')).toEqual([
      { n: 1, label: "Иванов; Пётр", amount: 2, errors: [] },
      { n: 2, label: 'Карта "Синяя"', amount: 1, errors: [] },
      { n: 3, label: "две\nстроки", amount: 3, errors: [] },
    ]);
  });

  it("trims labels and drops empty ones", () => {
    expect(ok("  Карта 1 ; 2 \n ;3")).toEqual([
      { n: 1, label: "Карта 1", amount: 2, errors: [] },
      { n: 2, amount: 3, errors: [] },
    ]);
  });

  it("marks wrong amounts and long labels per row", () => {
    const rows = ok(`label;amount\nКарта 1;abc\nКарта 2;1.5\nКарта 3;0\nКарта 4;7\n${"x".repeat(81)};1\n`, 6);
    expect(rows.map((r) => r.errors)).toEqual([["amount"], ["amount"], ["range"], ["range"], ["label"]]);
    expect(rows[0]).toMatchObject({ n: 1, label: "Карта 1" });
    expect(rows[0]?.amount).toBeUndefined();
  });

  it("refuses extra columns and an empty file", () => {
    expect(parseCardImportCsv("a;1;x\n", 6)).toEqual({ ok: false, error: "columns", line: 1 });
    expect(parseCardImportCsv("label;amount\nКарта;1\nКарта;2;3\n", 6)).toEqual({ ok: false, error: "columns", line: 3 });
    expect(parseCardImportCsv("﻿\r\n\r\n", 6)).toEqual({ ok: false, error: "empty" });
    expect(parseCardImportCsv("label;amount\n", 6)).toEqual({ ok: false, error: "empty" });
  });

  it("keeps every row past the limit so the page can ask to split the file", () => {
    const text = Array.from({ length: maxRows + 1 }, (_, i) => `Карта ${i};1`).join("\n");
    expect(ok(text)).toHaveLength(1001);
  });

  it("has a sample file it can read", () => {
    expect(ok(sampleCsv)).toHaveLength(2);
    expect(sampleCsv.startsWith("﻿label;amount\r\n")).toBe(true);
  });
});

describe("amountLimit", () => {
  const program = { counters: { stamps: {}, points: { carryOver: true } }, rewards: [{ id: "a", counter: "stamps", cost: 6 }, { id: "b", counter: "stamps", cost: 9 }] };
  it("is the dearest reward without carry-over, else 10000", () => {
    expect(amountLimit(program, "stamps")).toBe(9);
    expect(amountLimit(program, "points")).toBe(10_000);
    expect(amountLimit({ counters: { stamps: {} }, rewards: [] }, "stamps")).toBe(10_000);
  });
});

describe("resultCsv", () => {
  it("writes label;amount;link;expiresAt with a BOM, CRLF, quotes and a formula guard", () => {
    const text = resultCsv([
      { label: "Карта 101", amount: 4, claimUrl: "https://app.example/claim?token=a", expiresAt: "2027-03-09T10:00:00Z" },
      { label: '=HYPERLINK("x");1', amount: 2, claimUrl: "https://app.example/claim?token=b", expiresAt: "2027-03-09T10:00:00Z" },
      { amount: 1, expiresAt: "2027-03-09T10:00:00Z" },
    ]);
    expect(text).toBe(
      "﻿label;amount;link;expiresAt\r\n" +
        "Карта 101;4;https://app.example/claim?token=a;2027-03-09T10:00:00Z\r\n" +
        `"'=HYPERLINK(""x"");1";2;https://app.example/claim?token=b;2027-03-09T10:00:00Z\r\n` +
        ";1;;2027-03-09T10:00:00Z\r\n",
    );
  });
});
