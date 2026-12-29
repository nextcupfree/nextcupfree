// Report queries: access, datasets, measures, time buckets, order, limit and validation (docs/protocol.md, «Язык отчётов»).
import { beforeEach, describe, expect, it } from "vitest";
import type { Broadcast, Query, Segment } from "@nextcupfree/sdk";
import {
  Actor,
  advance,
  advanceToLocal,
  exampleProgram,
  instant,
  loc,
  makePushReady,
  query,
  refusal,
  scanIn,
  serverNow,
  skipIfNotImplemented,
  waitForNotifications,
  world,
  type World,
} from "../support.ts";

const day = 86400;
/** The same device scanning the same register within 60 s is deduplicated. */
const afterDedupe = 61;

describe("reports", () => {
  let w: World;
  beforeEach(async () => {
    w = await world(exampleProgram({ welcome: 1 }));
  });

  const accrue = (customerId: string, amount: number) =>
    w.ownerA.client.commands.accrualCreate({ customerId, programId: w.a.programId, counter: "stamps", amount, registerId: loc(w.a, 0).registerId });

  /** A new guest that scanned business A `scans` times (61 s apart). */
  async function guestWithScans(name: string, scans: number): Promise<{ guest: Actor; customerId: string }> {
    const guest = new Actor(name);
    let customerId = "";
    for (let i = 0; i < scans; i++) {
      if (i > 0) await advance(afterDedupe);
      customerId = await scanIn(w.a, guest);
    }
    return { guest, customerId };
  }

  it("is run by the Owner only", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await query(w.ownerA, { dataset: "customers" });
      expect(await refusal(ctx, () => w.cashierA.client.reports.query({ dataset: "customers" }))).toMatchObject({ code: "FORBIDDEN", status: 403 });
      expect(await refusal(ctx, () => new Actor("anonymous").client.reports.query({ dataset: "customers" }))).toMatchObject({ code: "UNAUTHENTICATED", status: 401 });
    }));

  it("counts the Customers of the caller's business on the free plan", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest);
      await scanIn(w.a, new Actor("second"));
      await scanIn(w.b, new Actor("other business"));
      const r = await query(w.ownerA, { dataset: "customers" });
      expect(r.columns).toEqual([{ name: "count", type: "number" }]);
      expect(r.rows).toEqual([[2]]);
      expect(r.truncated).toBe(false);
      expect((await query(w.ownerB, { dataset: "customers", measures: ["count"] })).rows).toEqual([[1]]);
    }));

  it("filters Customers by pushReady", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest);
      await makePushReady(w.guest, w.a.businessId);
      await scanIn(w.a, new Actor("silent"));
      const r = await query(w.ownerA, { dataset: "customers", filters: [{ field: "pushReady", op: "eq", value: true }] });
      expect(r.rows).toEqual([[1]]);
    }));

  it("keeps the Operations and Scans of a deleted guest but drops the Customer", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const leaving = await guestWithScans("leaving", 1);
      await accrue(leaving.customerId, 2);
      await scanIn(w.a, w.guest);
      await leaving.guest.client.guest.deleteData();
      expect((await query(w.ownerA, { dataset: "customers" })).rows).toEqual([[1]]);
      expect((await query(w.ownerA, { dataset: "scans" })).rows).toEqual([[2]]);
      const ops = await query(w.ownerA, { dataset: "operations", measures: ["sum:amount"], filters: [{ field: "kind", op: "eq", value: "accrual" }] });
      expect(ops.rows).toEqual([[2]]);
    }));

  it("sums Operations by kind and counts distinct Customers", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const first = await scanIn(w.a, w.guest);
      const second = await scanIn(w.a, new Actor("second"));
      await accrue(first, 3);
      await accrue(second, 2);
      await w.ownerA.client.commands.operationAdjust({ customerId: first, programId: w.a.programId, counter: "stamps", amount: -1, reason: "ошибка кассира" });
      const r = await query(w.ownerA, { dataset: "operations", dimensions: ["kind"], measures: ["sum:amount", "countDistinct:customerId", "count"] });
      expect(r.columns).toEqual([
        { name: "kind", type: "string" },
        { name: "sum:amount", type: "number" },
        { name: "countDistinct:customerId", type: "number" },
        { name: "count", type: "number" },
      ]);
      // ordered by every dimension ascending
      expect(r.rows).toEqual([
        ["accrual", 5, 2, 2],
        ["adjustment", -1, 1, 1],
        ["welcome", 2, 2, 2],
      ]);
    }));

  it("returns single Operations and Scans with their exact time by id", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const customerId = await scanIn(w.a, w.guest);
      const accruals: { id: string; at: number }[] = [];
      for (const amount of [1, 2]) {
        await advance(afterDedupe);
        const { operation } = await accrue(customerId, amount);
        accruals.push({ id: operation.id, at: instant(operation.createdAt) });
      }
      const [first, second] = accruals;
      const rows = await query(w.ownerA, {
        dataset: "operations",
        dimensions: ["id", "staffId", "customerId"],
        measures: ["min:createdAt"],
        filters: [{ field: "kind", op: "eq", value: "accrual" }],
        order: [{ field: "min:createdAt" }],
      });
      expect(rows.rows.map((r) => [r[0], r[2], instant(r[3])])).toEqual([
        [first?.id, customerId, first?.at],
        [second?.id, customerId, second?.at],
      ]);

      const named = { dataset: "operations", dimensions: ["id", "registerId"], measures: ["sum:amount", "sum:receiptAmount"] } as const;
      const byId = await query(w.ownerA, { ...named, dimensions: [...named.dimensions], measures: [...named.measures], filters: [{ field: "id", op: "in", value: [second?.id] }] });
      expect(byId.rows).toEqual([[second?.id, loc(w.a, 0).registerId, 2, null]]);

      const staffId = rows.rows[0]?.[1];
      const others = await query(w.ownerA, { dataset: "operations", filters: [{ field: "kind", op: "eq", value: "accrual" }, { field: "staffId", op: "neq", value: staffId }] });
      expect(others.rows).toEqual([[0]]);
    }));

  it("has a Scan for a guest found by Guest code", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const customerId = await scanIn(w.a, w.guest);
      await advance(3600);
      const { code } = await w.guest.client.guest.code();
      await w.cashierA.client.registers.lookup(loc(w.a, 0).registerId, { guestCode: code });
      const lookedUpAt = await serverNow();
      const { rows } = await query(w.ownerA, { dataset: "scans", dimensions: ["id", "customerId"], measures: ["min:createdAt"], order: [{ field: "min:createdAt", dir: "desc" }] });
      expect(rows.map((r) => r[1])).toEqual([customerId, customerId]);
      expect(Math.abs(instant(rows[0]?.[2]) - lookedUpAt.getTime())).toBeLessThan(5000);
    }));

  it("returns single Broadcast and Reminder notifications with their Customer and sending time", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      w = await world(exampleProgram({ welcome: 1 }), { planA: { features: ["broadcasts", "reminders"] } });
      await w.ownerA.client.entities.update("program", w.a.programId, { reminders: { winBack: { afterDays: 7 } } });
      await advanceToLocal(23, 0);
      const customerId = await scanIn(w.a, w.guest);
      await makePushReady(w.guest, w.a.businessId);

      // Sent in quiet hours: the time of the row is the delivery at 09:00, not the moment of `broadcast.send`.
      const segment = (await w.ownerA.client.entities.create("segment", { name: "Все клиенты", query: { dataset: "customers", filters: [] } })) as Segment;
      const draft = (await w.ownerA.client.entities.create("broadcast", { title: "Новое меню", body: "Тыквенный латте", segmentId: segment.id })) as Broadcast;
      await w.ownerA.client.commands.broadcastSend({ broadcastId: draft.id });
      const single = { dataset: "notifications", measures: ["min:createdAt"] } as const;
      const broadcasts = () =>
        query(w.ownerA, { ...single, measures: [...single.measures], dimensions: ["id", "customerId", "broadcastId"], filters: [{ field: "kind", op: "eq", value: "broadcast" }] });
      expect((await broadcasts()).rows).toEqual([]);
      const morning = await advanceToLocal(9, 1);
      await waitForNotifications(customerId, 1, "broadcast");
      const { rows } = await broadcasts();
      expect(rows.map((r) => [r[1], r[2]])).toEqual([[customerId, draft.id]]);
      expect(Math.abs(instant(rows[0]?.[3]) - morning.getTime())).toBeLessThan(10_000);

      await advance(8 * day);
      const week = await advanceToLocal(12, 0);
      await waitForNotifications(customerId, 1, "reminder.winBack");
      const reminders = await query(w.ownerA, {
        ...single,
        measures: [...single.measures],
        dimensions: ["id", "customerId", "kind"],
        filters: [{ field: "kind", op: "in", value: ["reminder.almostThere", "reminder.rewardWaiting", "reminder.winBack", "reminder.expiring", "reminder.birthday"] }],
      });
      expect(reminders.rows.map((r) => [r[1], r[2]])).toEqual([[customerId, "reminder.winBack"]]);
      const sentAt = instant(reminders.rows[0]?.[3]);
      expect(sentAt).toBeGreaterThan(morning.getTime());
      expect(sentAt).toBeLessThan(week.getTime() + 10_000);
    }));

  it("returns one row without dimensions, also on no data", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const r = await query(w.ownerA, { dataset: "operations", measures: ["count", "sum:amount", "max:createdAt"], filters: [{ field: "kind", op: "eq", value: "redemption" }] });
      expect(r.columns).toEqual([
        { name: "count", type: "number" },
        { name: "sum:amount", type: "number" },
        { name: "max:createdAt", type: "time" },
      ]);
      expect(r.rows).toEqual([[0, null, null]]);
    }));

  it("puts day buckets into the requested time zone", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const lateEvening = await advanceToLocal(23, 30, "Europe/Moscow");
      await scanIn(w.a, w.guest);
      await advance(3600);
      await scanIn(w.a, new Actor("after midnight"));
      const moscow = await query(w.ownerA, { dataset: "scans", dimensions: ["createdAt"], timeGrain: "day", timeZone: "Europe/Moscow" });
      expect(moscow.columns).toEqual([
        { name: "createdAt", type: "time" },
        { name: "count", type: "number" },
      ]);
      // advanceToLocal lands on 23:30:00 plus the milliseconds of the current second
      const midnightBefore = Math.floor(lateEvening.getTime() / 1000) * 1000 - (23 * 3600 + 30 * 60) * 1000;
      expect(moscow.rows.map((r) => [instant(r[0]), r[1]])).toEqual([
        [midnightBefore, 1],
        [midnightBefore + day * 1000, 1],
      ]);
      // 23:30 and 00:30 in Moscow are 20:30 and 21:30 UTC: one UTC day
      const utc = await query(w.ownerA, { dataset: "scans", dimensions: ["createdAt"], timeGrain: "day" });
      expect(utc.rows.map((r) => r[1])).toEqual([2]);
    }));

  it("starts week buckets on Monday", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest);
      const r = await query(w.ownerA, { dataset: "scans", dimensions: ["createdAt"], timeGrain: "week", measures: ["count", "min:createdAt"] });
      expect(r.rows).toHaveLength(1);
      const start = new Date(instant(r.objects[0]?.["createdAt"]));
      expect([start.getUTCDay(), start.getUTCHours(), start.getUTCMinutes()]).toEqual([1, 0, 0]);
      const scannedAt = instant(r.objects[0]?.["min:createdAt"]);
      expect(scannedAt).toBeGreaterThanOrEqual(start.getTime());
      expect(scannedAt).toBeLessThan(start.getTime() + 7 * day * 1000);
    }));

  it("orders, limits and reports truncation (top guests)", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const top = await guestWithScans("top", 3);
      const middle = await guestWithScans("middle", 2);
      await guestWithScans("rare", 1);
      const q: Query = { dataset: "scans", dimensions: ["customerId"], order: [{ field: "count", dir: "desc" }], limit: 2 };
      const r = await query(w.ownerA, q);
      expect(r.rows).toEqual([
        [top.customerId, 3],
        [middle.customerId, 2],
      ]);
      expect(r.truncated).toBe(true);
      expect(String(r.rows[0]?.[0])).toMatch(/^cus_/);
      expect((await query(w.ownerA, { ...q, limit: 3 })).truncated).toBe(false);
    }));

  it("counts relative time from the moment of the request", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest);
      await advance(2 * day);
      await scanIn(w.a, new Actor("recent"));
      const r = await query(w.ownerA, { dataset: "customers", filters: [{ field: "createdAt", op: "gte", value: "-1d" }] });
      expect(r.rows).toEqual([[1]]);
    }));

  it("counts confirmed Redemptions and sent notifications by kind", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      w = await world(exampleProgram({ welcome: 1 }), { planA: { features: ["broadcasts"] } });
      await advanceToLocal(12, 0, "Europe/Moscow");
      const customerId = await scanIn(w.a, w.guest);
      await makePushReady(w.guest, w.a.businessId);
      await w.ownerA.client.commands.operationAdjust({ customerId, programId: w.a.programId, counter: "stamps", amount: 5, reason: "перенос с бумажной карты" });
      const { redemption } = await w.ownerA.client.commands.redemptionRequest({ customerId, programId: w.a.programId, rewardId: "free-coffee" });
      const confirm = (await waitForNotifications(customerId, 1, "redemption.confirm"))[0];
      await w.guest.client.guest.confirmRedemption(redemption.id, { token: confirm?.payload.confirmToken ?? "" });

      const segment = (await w.ownerA.client.entities.create("segment", { name: "Все клиенты", query: { dataset: "customers", filters: [] } })) as Segment;
      const draft = (await w.ownerA.client.entities.create("broadcast", { title: "Новое меню", body: "Тыквенный латте", segmentId: segment.id })) as Broadcast;
      await w.ownerA.client.commands.broadcastSend({ broadcastId: draft.id });
      await waitForNotifications(customerId, 1, "broadcast");

      const redemptions = await query(w.ownerA, { dataset: "redemptions", filters: [{ field: "status", op: "eq", value: "confirmed" }] });
      expect(redemptions.rows).toEqual([[1]]);
      const notifications = await query(w.ownerA, { dataset: "notifications", dimensions: ["kind"] });
      expect(notifications.rows).toEqual([
        ["broadcast", 1],
        ["redemption.confirm", 1],
      ]);
      const ofBroadcast = await query(w.ownerA, { dataset: "notifications", filters: [{ field: "broadcastId", op: "eq", value: draft.id }] });
      expect(ofBroadcast.rows).toEqual([[1]]);
    }));

  it("counts custom entities and groups by attrs", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      for (const kind of ["coffee", "coffee", "tea"]) await w.ownerA.client.entities.create("x-promo", { attrs: { owner: { kind } } });
      await w.ownerB.client.entities.create("x-promo", { attrs: { owner: { kind: "coffee" } } });
      const r = await query(w.ownerA, { dataset: "entities:x-promo", dimensions: ["attrs.owner.kind"] });
      expect(r.columns).toEqual([
        { name: "attrs.owner.kind", type: "json" },
        { name: "count", type: "number" },
      ]);
      expect(r.rows).toEqual([
        ["coffee", 2],
        ["tea", 1],
      ]);
      const tea = await query(w.ownerA, { dataset: "entities:x-promo", filters: [{ field: "attrs.owner.kind", op: "eq", value: "tea" }] });
      expect(tea.rows).toEqual([[1]]);
    }));

  it("groups Scans by the Location of their Register", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await scanIn(w.a, w.guest, 0);
      await scanIn(w.a, w.guest, 1);
      await scanIn(w.a, new Actor("second"), 1);
      await scanIn(w.b, new Actor("other business"));
      const r = await query(w.ownerA, { dataset: "scans", dimensions: ["locationId"], measures: ["count", "countDistinct:customerId"] });
      expect(r.columns).toEqual([
        { name: "locationId", type: "string" },
        { name: "count", type: "number" },
        { name: "countDistinct:customerId", type: "number" },
      ]);
      const expected: unknown[][] = [
        [loc(w.a, 0).locationId, 1, 1],
        [loc(w.a, 1).locationId, 2, 2],
      ];
      // ordered by the dimension ascending, text by code points
      expected.sort((x, y) => (String(x[0]) < String(y[0]) ? -1 : 1));
      expect(r.rows).toEqual(expected);
    }));

  it("gives null locationId to rows without a Register and moves history with a moved Register", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const customerId = await scanIn(w.a, w.guest, 1);
      await w.ownerA.client.commands.operationAdjust({ customerId, programId: w.a.programId, counter: "stamps", amount: 2, reason: "перенос с бумажной карты" });
      const adjustments = await query(w.ownerA, { dataset: "operations", dimensions: ["locationId"], filters: [{ field: "kind", op: "eq", value: "adjustment" }] });
      expect(adjustments.rows).toEqual([[null, 1]]);

      await w.ownerA.client.entities.update("register", loc(w.a, 1).registerId, { locationId: loc(w.a, 0).locationId });
      const scans = await query(w.ownerA, { dataset: "scans", dimensions: ["locationId"] });
      expect(scans.rows).toEqual([[loc(w.a, 0).locationId, 1]]);
      const inFirst = await query(w.ownerA, { dataset: "redemptions", filters: [{ field: "locationId", op: "eq", value: loc(w.a, 0).locationId }] });
      expect(inFirst.rows).toEqual([[0]]);
    }));

  const invalid: Array<[string, Query, string]> = [
    ["an unknown filter field", { dataset: "customers", filters: [{ field: "amount", op: "gt", value: 1 }] }, "filters.0"],
    ["an attrs path with a bad key", { dataset: "customers", filters: [{ field: "attrs.owner.bad key", op: "exists" }] }, "filters.0"],
    ["a comparison on an id", { dataset: "scans", filters: [{ field: "customerId", op: "gt", value: "cus_x" }] }, "filters.0"],
    ["a sum of a text field", { dataset: "customers", measures: ["sum:marker"] }, "measures.0"],
    ["an unknown measure field", { dataset: "scans", measures: ["count", "max:amount"] }, "measures.1"],
    ["a repeated measure", { dataset: "scans", measures: ["count", "count"] }, "measures.1"],
    ["an attrs field in a measure", { dataset: "customers", measures: ["countDistinct:attrs.owner.kind"] }, "measures.0"],
    ["four dimensions", { dataset: "operations", dimensions: ["kind", "counter", "programId", "registerId"] }, "dimensions"],
    ["a repeated dimension", { dataset: "operations", dimensions: ["kind", "kind"] }, "dimensions.1"],
    ["an unknown dimension", { dataset: "scans", dimensions: ["kind"] }, "dimensions.0"],
    ["a time dimension without timeGrain", { dataset: "scans", dimensions: ["createdAt"] }, "timeGrain"],
    ["timeGrain without a time dimension", { dataset: "scans", dimensions: ["registerId"], timeGrain: "day" }, "timeGrain"],
    ["order by a field that is not a column", { dataset: "scans", dimensions: ["registerId"], order: [{ field: "createdAt" }] }, "order.0"],
    ["an unknown time zone", { dataset: "scans", dimensions: ["createdAt"], timeGrain: "day", timeZone: "Mars/Olympus" }, "timeZone"],
    ["locationId of notifications", { dataset: "notifications", dimensions: ["locationId"] }, "dimensions.0"],
    ["locationId of customers", { dataset: "customers", filters: [{ field: "locationId", op: "eq", value: "loc_x" }] }, "filters.0"],
  ];

  it.for(invalid)("refuses %s", ([, q, field], ctx) =>
    skipIfNotImplemented(ctx, async () => {
      expect(await refusal(ctx, () => w.ownerA.client.reports.query(q))).toMatchObject({ code: "VALIDATION_FAILED", status: 400, details: { field } });
    }),
  );
});
