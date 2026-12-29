import { describe, expect, it } from "vitest";
import { errorBody, fakeServer, type ServerCall } from "../../test-utils.tsx";
import { loadRows } from "./load-came-back.ts";

type Filter = { field: string; op: string; value?: unknown };
type Body = { dataset: string; dimensions: string[]; measures: string[]; filters: Filter[] };
type Row = [id: string, customerId: string | null, at: string, extra?: unknown];

const now = Date.parse("2026-12-29T12:00:00Z");
const day = 24 * 60 * 60_000;
const at = (daysAgo: number) => new Date(now - daysAgo * day).toISOString();

const bodyOf = (call: ServerCall) => call.body as Body;
const valueOf = (body: Body, field: string, op: string) => body.filters.find((f) => f.field === field && f.op === op)?.value;

type Data = { broadcasts?: Row[]; reminders?: Row[]; scans?: Row[]; receipts?: Row[] };

/** Answers `/query` like a server with these rows that returns at most `maxRows`; `running` is the most requests at once. */
function server({ broadcasts = [], reminders = [], scans = [], receipts = [] }: Data, maxRows = 10_000) {
  let open = 0;
  const load = { running: 0 };
  const fake = fakeServer({
    "POST /query": async (call) => {
      load.running = Math.max(load.running, ++open);
      await Promise.resolve();
      const body = bodyOf(call);
      const [from, to] = [valueOf(body, "createdAt", "gte"), valueOf(body, "createdAt", "lt")].map((v) => (v === undefined ? undefined : Date.parse(String(v))));
      const all = body.dataset === "scans" ? scans : body.dataset === "operations" ? receipts : body.dimensions.includes("broadcastId") ? broadcasts : reminders;
      const within = all.filter(([, , time]) => Date.parse(time) >= (from ?? 0) && (to === undefined || Date.parse(time) < to));
      const rows = within.map(([id, customerId, time, extra]) => (body.dataset === "notifications" ? [id, customerId, extra, time] : body.dataset === "operations" ? [id, customerId, time, extra] : [id, customerId, time]));
      open--;
      return { body: { columns: [], rows: rows.slice(0, maxRows), truncated: rows.length > maxRows } };
    },
  });
  return { ...fake, load };
}

describe("loadRows", () => {
  it("loads messages, the Scans from 14 days earlier and the receipts, one request at a time", async () => {
    const fake = server({
      broadcasts: [["ntf_1", "cus_1", at(20), "brc_1"]],
      reminders: [["ntf_2", "cus_2", at(3), "reminder.winBack"]],
      scans: [["scn_1", "cus_1", at(40)]],
      receipts: [["op_1", "cus_1", at(19), 49990]],
    });
    expect(await loadRows(fake.client, { period: 30, now })).toEqual({
      messages: [
        { customerId: "cus_1", kind: "broadcast", broadcastId: "brc_1", at: now - 20 * day },
        { customerId: "cus_2", kind: "reminder.winBack", broadcastId: null, at: now - 3 * day },
      ],
      scans: [{ customerId: "cus_1", at: now - 40 * day }],
      receipts: [{ customerId: "cus_1", at: now - 19 * day, amount: 49990 }],
    });
    const bodies = fake.calls.map(bodyOf);
    expect(bodies.map((b) => [b.dataset, valueOf(b, "createdAt", "gte")])).toEqual([
      ["notifications", at(30)],
      ["notifications", at(30)],
      ["scans", at(44)],
      ["operations", at(30)],
    ]);
    // Open at the end: the server clock may run ahead of the browser's.
    for (const body of bodies) expect(valueOf(body, "createdAt", "lt")).toBeUndefined();
    expect(fake.load.running).toBe(1);
  });

  it("asks only for advertising messages and for Accruals with a receipt", async () => {
    const fake = server({ broadcasts: [["ntf_1", "cus_1", at(1), "brc_1"]] });
    await loadRows(fake.client, { period: 90, now });
    const [broadcasts, reminders, , receipts] = fake.calls.map(bodyOf);
    expect(broadcasts!.filters).toContainEqual({ field: "kind", op: "eq", value: "broadcast" });
    expect(reminders!.filters).toContainEqual({
      field: "kind",
      op: "in",
      value: ["reminder.almostThere", "reminder.rewardWaiting", "reminder.winBack", "reminder.expiring", "reminder.birthday"],
    });
    expect(receipts!.filters).toContainEqual({ field: "kind", op: "eq", value: "accrual" });
    expect(receipts!.filters).toContainEqual({ field: "receiptAmount", op: "exists" });
  });

  it("asks for nothing else without messages", async () => {
    const fake = server({ scans: [["scn_1", "cus_1", at(1)]] });
    expect(await loadRows(fake.client, { period: 30, now })).toEqual({ messages: [], scans: [], receipts: [] });
    expect(fake.calls).toHaveLength(2);
  });

  it("splits a truncated answer, still one request at a time", async () => {
    const scans = Array.from({ length: 40 }, (_, i): Row => [`scn_${i}`, "cus_1", at(i + 0.5)]);
    const fake = server({ broadcasts: [["ntf_1", "cus_1", at(20), "brc_1"]], scans }, 6);
    const rows = await loadRows(fake.client, { period: 30, now });
    expect(rows?.scans.map((s) => s.at).sort()).toEqual(scans.map((s) => Date.parse(s[2])).sort());
    expect(fake.load.running).toBe(1);
  });

  it("gives nothing when a minute still has too many rows", async () => {
    const broadcasts = Array.from({ length: 5 }, (_, i): Row => [`ntf_${i}`, `cus_${i}`, at(2), "brc_1"]);
    expect(await loadRows(server({ broadcasts }, 3).client, { period: 30, now })).toBeNull();
  });

  it("fails when a query fails", async () => {
    const fake = fakeServer({ "POST /query": () => ({ status: 500, body: errorBody("INTERNAL") }) });
    await expect(loadRows(fake.client, { period: 30, now })).rejects.toThrow();
  });
});
