import { describe, expect, it } from "vitest";
import { errorBody, fakeServer, type ServerCall } from "../../test-utils.tsx";
import { loadAccrualDetails, loadRows } from "./load-signals.ts";
import type { Accrual } from "./signals.ts";

type Filter = { field: string; op: string; value?: unknown };
type Body = { dataset: string; dimensions?: string[]; measures?: string[]; filters: Filter[] };
type Op = { id: string; at: string; staffId?: string; customerId?: string; programId?: string };

const now = Date.parse("2026-12-29T12:00:00Z");
const minute = 60_000;
const day = 24 * 60 * minute;

const bodies = (calls: ServerCall[], dataset: string) => calls.map((c) => c.body as Body).filter((b) => b.dataset === dataset);
const valueOf = (body: Body, field: string, op: string) => body.filters.find((f) => f.field === field && f.op === op)?.value;

/** Answers `/query` like a server with these rows that returns at most `maxRows`. */
function server(operations: Op[], scans: { id: string; at: string; customerId: string }[], maxRows = 10_000) {
  const within = (body: Body) => (row: { at: string }) => {
    const from = valueOf(body, "createdAt", "gte");
    const to = valueOf(body, "createdAt", "lt");
    const at = Date.parse(row.at);
    return at >= Date.parse(String(from)) && (to === undefined || at < Date.parse(String(to)));
  };
  return fakeServer({
    "POST /query": (call) => {
      const body = call.body as Body;
      let rows: unknown[][];
      if (body.dataset === "scans") rows = scans.filter(within(body)).map((s) => [s.id, s.customerId, s.at]);
      else if (body.dimensions?.[0] === "programId") rows = [...new Set(operations.filter(within(body)).map((o) => o.programId ?? "prg_1"))].map((id) => [id, 1]);
      else
        rows = operations
          .filter(within(body))
          .filter((o) => (o.programId ?? "prg_1") === valueOf(body, "programId", "eq"))
          .map((o) => [o.id, o.staffId ?? "stf_1", o.customerId ?? "cus_1", o.at]);
      return { body: { columns: [], rows: rows.slice(0, maxRows), truncated: rows.length > maxRows } };
    },
  });
}

describe("loadRows", () => {
  it("loads the Accruals of other Staff members per Program and the Scans half an hour earlier", async () => {
    const fake = server(
      [
        { id: "op_1", at: "2026-12-28T09:00:00Z" },
        { id: "op_2", at: "2026-12-28T10:00:00.250Z", programId: "prg_2", staffId: "stf_2", customerId: "cus_2" },
      ],
      [{ id: "scn_1", at: "2026-12-28T08:59:00Z", customerId: "cus_1" }],
    );
    const rows = await loadRows(fake.client, { period: 7, meId: "stf_owner", now });
    expect(rows).toEqual({
      accruals: [
        { id: "op_1", staffId: "stf_1", customerId: "cus_1", programId: "prg_1", at: Date.parse("2026-12-28T09:00:00Z") },
        { id: "op_2", staffId: "stf_2", customerId: "cus_2", programId: "prg_2", at: Date.parse("2026-12-28T10:00:00.250Z") },
      ],
      scans: [{ customerId: "cus_1", at: Date.parse("2026-12-28T08:59:00Z") }],
    });
    for (const body of bodies(fake.calls, "operations")) {
      expect(body.filters).toContainEqual({ field: "kind", op: "eq", value: "accrual" });
      expect(body.filters).toContainEqual({ field: "staffId", op: "neq", value: "stf_owner" });
      expect(valueOf(body, "createdAt", "gte")).toBe(new Date(now - 7 * day).toISOString());
      // Open at the end: the server clock may run ahead of the browser's.
      expect(valueOf(body, "createdAt", "lt")).toBeUndefined();
    }
    expect(valueOf(bodies(fake.calls, "scans")[0]!, "createdAt", "gte")).toBe(new Date(now - 7 * day - 30 * minute).toISOString());
  });

  it("asks for 30 days in weeks without gaps", async () => {
    const fake = server([], []);
    await loadRows(fake.client, { period: 30, meId: "stf_owner", now });
    const scans = bodies(fake.calls, "scans");
    expect(scans).toHaveLength(5);
    scans.slice(1).forEach((body, i) => expect(valueOf(body, "createdAt", "gte")).toBe(valueOf(scans[i]!, "createdAt", "lt")));
    expect(valueOf(scans.at(-1)!, "createdAt", "lt")).toBeUndefined();
  });

  it("splits a truncated answer until every row is there, each once", async () => {
    const operations = Array.from({ length: 40 }, (_, i) => ({ id: `op_${i}`, at: new Date(now - (i + 1) * 3 * 60 * minute).toISOString() }));
    const scans = operations.map((o, i) => ({ id: `scn_${i}`, at: o.at, customerId: "cus_1" }));
    const rows = await loadRows(server(operations, scans, 6).client, { period: 7, meId: "stf_owner", now });
    expect(rows?.accruals.map((a) => a.id).sort()).toEqual(operations.map((o) => o.id).sort());
    expect(rows?.scans).toHaveLength(40);
  });

  it("gives nothing when a minute still has too many rows", async () => {
    const operations = Array.from({ length: 5 }, (_, i) => ({ id: `op_${i}`, at: "2026-12-28T09:00:00Z" }));
    expect(await loadRows(server(operations, [], 3).client, { period: 7, meId: "stf_owner", now })).toBeNull();
  });

  it("fails when a query fails", async () => {
    const fake = fakeServer({ "POST /query": () => ({ status: 500, body: errorBody("INTERNAL") }) });
    await expect(loadRows(fake.client, { period: 7, meId: "stf_owner", now })).rejects.toMatchObject({ code: "INTERNAL" });
  });
});

describe("loadAccrualDetails", () => {
  it("adds the Register, amount and receipt, in the given order", async () => {
    const fake = fakeServer({
      "POST /query": () => ({
        body: {
          columns: [],
          rows: [
            ["op_1", "reg_1", 2, 49990],
            ["op_2", null, 1, null],
          ],
          truncated: false,
        },
      }),
    });
    const accrual = (id: string): Accrual => ({ id, staffId: "stf_1", customerId: "cus_1", programId: "prg_1", at: now });
    expect(await loadAccrualDetails(fake.client, [accrual("op_2"), accrual("op_1"), accrual("op_gone")])).toEqual([
      { ...accrual("op_2"), registerId: null, amount: 1, receiptAmount: null },
      { ...accrual("op_1"), registerId: "reg_1", amount: 2, receiptAmount: 49990 },
      { ...accrual("op_gone"), registerId: null, amount: null, receiptAmount: null },
    ]);
    expect(valueOf(fake.calls[0]!.body as Body, "id", "in")).toEqual(["op_2", "op_1", "op_gone"]);
  });
});
