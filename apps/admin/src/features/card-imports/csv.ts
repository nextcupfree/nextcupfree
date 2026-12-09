// Card import files: reads the Owner's CSV (label;amount) and writes the result file with Claim links.
// Pure functions: the page shows the preview and sends JSON rows (the server has no CSV parser).

/** Rows of one `cardImport.create`. */
export const maxRows = 1000;
/** The amount limit of a counter with carry-over or without rewards. */
export const maxAmount = 10_000;
/** Longest label after trimming. */
export const maxLabel = 80;

export type RowError = "amount" | "range" | "label";
/** One data row: `n` counts data rows from 1 (the header is not counted). */
export type ParsedRow = { n: number; label?: string; amount?: number; errors: RowError[] };
export type ParseResult = { ok: true; rows: ParsedRow[] } | { ok: false; error: "columns"; line: number } | { ok: false; error: "empty" };

type CounterLike = { carryOver?: boolean };
type RewardLike = { counter: string; cost: number };

/** The largest amount of a row: the dearest reward of the counter without carry-over, else 10000 (as the server checks). */
export function amountLimit(program: { counters: Record<string, CounterLike>; rewards: readonly RewardLike[] }, counter: string): number {
  if (program.counters[counter]?.carryOver === true) return maxAmount;
  const costs = program.rewards.filter((r) => r.counter === counter).map((r) => r.cost);
  return costs.length > 0 ? Math.max(...costs) : maxAmount;
}

/** Records of an RFC 4180 text: quotes, doubled quotes, line breaks inside quotes; each with its first line number. */
function records(text: string, delimiter: string): { line: number; cells: string[] }[] {
  const out: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  let line = 1;
  let start = 1;
  const endRecord = () => {
    cells.push(cell);
    out.push({ line: start, cells });
    cells = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else {
        if (ch === "\n") line++;
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell.trim() === "") {
      cell = "";
      quoted = true;
    } else if (ch === delimiter) {
      cells.push(cell);
      cell = "";
    } else if (ch === "\r" && text[i + 1] === "\n") {
      continue;
    } else if (ch === "\n" || ch === "\r") {
      endRecord();
      line++;
      start = line;
    } else cell += ch;
  }
  if (cell !== "" || cells.length > 0) endRecord();
  return out;
}

/** `;` when the first line has one outside quotes, else `,`. */
function delimiterOf(text: string): string {
  const first = text.split(/\r?\n|\r/, 1)[0] ?? "";
  const bare = first.replace(/"[^"]*"/g, "");
  return bare.includes(";") ? ";" : ",";
}

const integer = /^[+-]?\d+$/;

/**
 * Reads `label;amount` rows (UTF-8, BOM optional, `;` or `,`, RFC 4180 quotes). One column is the amount,
 * two are label and amount; more is a file error. The first row is a header when its amount is not a number.
 * Every row keeps its errors: an amount that is not an integer, outside 1…limit, a label over 80 characters.
 */
export function parseCardImportCsv(text: string, limit: number): ParseResult {
  const body = text.replace(/^﻿/, "");
  const all = records(body, delimiterOf(body)).filter((r) => r.cells.some((c) => c.trim() !== ""));
  const rows: ParsedRow[] = [];
  for (const [i, record] of all.entries()) {
    const { cells, line } = record;
    if (cells.length > 2) return { ok: false, error: "columns", line };
    const rawAmount = (cells.length === 2 ? cells[1] : cells[0])?.trim() ?? "";
    if (i === 0 && !integer.test(rawAmount)) continue; // header
    const label = cells.length === 2 ? cells[0]?.trim() : undefined;
    const row: ParsedRow = { n: rows.length + 1, errors: [] };
    if (label) row.label = label;
    if (!integer.test(rawAmount)) row.errors.push("amount");
    else {
      const amount = Number(rawAmount);
      row.amount = amount;
      if (amount < 1 || amount > limit) row.errors.push("range");
    }
    if (label && [...label].length > maxLabel) row.errors.push("label");
    rows.push(row);
  }
  return rows.length === 0 ? { ok: false, error: "empty" } : { ok: true, rows };
}

/** A cell of a written CSV: a formula guard (`'` before = + - @ TAB CR) and quotes when needed. */
function cell(value: string): string {
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[;"\r\n]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
}

function csv(rows: string[][]): string {
  return `﻿${rows.map((r) => r.map(cell).join(";")).join("\r\n")}\r\n`;
}

/** The sample file the page offers. */
export const sampleCsv = csv([
  ["label", "amount"],
  ["Карта 101", "4"],
  ["Анна", "2"],
]);

export type ResultRow = { label?: string; amount: number; claimUrl?: string; expiresAt: string };

/** The result file: `label;amount;link;expiresAt`, BOM, `;`, CRLF; a row without a link (already claimed) has an empty link. */
export function resultCsv(rows: readonly ResultRow[]): string {
  return csv([["label", "amount", "link", "expiresAt"], ...rows.map((r) => [r.label ?? "", String(r.amount), r.claimUrl ?? "", r.expiresAt])]);
}
