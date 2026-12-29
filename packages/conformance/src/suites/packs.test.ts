import type { Customer, CustomerPack, GuestPackEntry, PackType, PackTypeInput, PrepaidPack, TestBusiness } from "@nextcupfree/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import {
  Actor,
  advance,
  exampleProgram,
  freshEmail,
  instant,
  lastEmail,
  listen,
  listenGuest,
  loc,
  makePushReady,
  notificationsAfterDispatch,
  ofType,
  operationsOf,
  query,
  refusal,
  scanIn,
  settle,
  skipIfNotImplemented,
  staff,
  tiersProgram,
  waitForNotifications,
  world,
  type World,
} from "../support.ts";

type Ctx = { skip: (note?: string) => never };
const minute = 60;
const coffee: PackTypeInput = { title: "10 кофе", units: 10, price: { amount: 160000, currency: "RUB" } };

describe("prepaid packs", () => {
  let w: World;
  let type: PackType;
  let customerId: string;
  beforeEach(async (ctx) => {
    w = await world();
    await skipIfNotImplemented(ctx, async () => {
      type = await createType();
    });
    customerId = await scanIn(w.a, w.guest);
  });

  const createType = async (input: Partial<PackTypeInput> = {}, owner = w.ownerA) =>
    (await owner.client.entities.create("pack-type", { ...coffee, ...input } as never)) as PackType;
  const patchType = async (id: string, patch: object, owner = w.ownerA) => (await owner.client.entities.update("pack-type", id, patch as never)) as PackType;
  const registerId = (i = 0, b: TestBusiness = w.a) => loc(b, i).registerId;
  type SellOver = Partial<Parameters<Actor["client"]["commands"]["packSell"]>[0]>;
  const sell = (over: SellOver = {}, actor = w.cashierA) =>
    actor.client.commands.packSell({ customerId, packTypeId: type.id, units: type.units, price: type.price, registerId: registerId(), ...over });
  const use = (packId: string, units = 1, actor = w.cashierA, register = registerId()) => actor.client.commands.packUse({ packId, units, registerId: register });
  const undo = (entryId: string, actor = w.cashierA) => actor.client.commands.packUndo({ entryId });
  const refund = (packId: string, amount: number, actor = w.ownerA) => actor.client.commands.packRefund({ packId, amount });
  const get = async (id: string, actor = w.ownerA) => (await actor.client.entities.get("prepaid-pack", id)) as PrepaidPack;
  const cardOf = async (guest = w.guest) => (await guest.client.guest.cards()).cards.find((c) => c.business.id === w.a.businessId)?.customer as Customer;
  const packsOf = async (guest = w.guest): Promise<CustomerPack[]> => (await cardOf(guest)).packs ?? [];
  const history = async (guest = w.guest, id = customerId): Promise<GuestPackEntry[]> => (await guest.client.guest.packEntries(id)).entries;
  /** `[code, field, reason]` of a refusal, without the missing ones. */
  const why = async (ctx: Ctx, fn: () => Promise<unknown>) => {
    const err = await refusal(ctx, fn);
    return [err.code, err.details["field"], err.details["reason"]].filter((x) => x !== undefined);
  };
  /** Email recovery on `phone` merges its cards into those of `guest`. */
  const recoverOn = async (phone: Actor, guest = w.guest) => {
    const email = freshEmail("guest");
    for (const actor of [guest, phone]) {
      await actor.client.guest.recovery.requestEmail({ email });
      await actor.client.guest.recovery.verifyEmail({ token: (await lastEmail(email, "guest-recovery")).token });
    }
  };

  describe("entity pack-type", () => {
    it("is edited by the Owner and read by staff of the business", async (ctx) => {
      expect(type).toMatchObject({ ...coffee, active: true });
      expect(await createType({ title: "  Обед  ", active: false })).toMatchObject({ title: "Обед", active: false });
      expect((await w.cashierA.client.entities.list("pack-type")).items).toHaveLength(2);
      expect(await w.cashierA.client.entities.get("pack-type", type.id)).toMatchObject({ id: type.id });
      expect(await why(ctx, () => createType({}, w.cashierA))).toEqual(["FORBIDDEN"]);
      expect(await why(ctx, () => patchType(type.id, { title: "x" }, w.cashierA))).toEqual(["FORBIDDEN"]);
      expect(await why(ctx, () => w.cashierA.client.entities.delete("pack-type", type.id))).toEqual(["FORBIDDEN"]);
      expect(await why(ctx, () => patchType(type.id, { title: "x" }, w.ownerB))).toEqual(["NOT_FOUND"]);
      expect((await w.ownerB.client.entities.list("pack-type")).items).toHaveLength(0);
    });

    it.each([
      ["a blank title", { title: "   " }],
      ["a title over 60 characters", { title: "x".repeat(61) }],
      ["1 unit", { units: 1 }],
      ["101 units", { units: 101 }],
      ["a zero price", { price: { amount: 0, currency: "RUB" as const } }],
      ["a price over the maximum", { price: { amount: 100_000_001, currency: "RUB" as const } }],
    ])("refuses %s on create and change", async (_name, input) => {
      await expect(createType(input)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
      await expect(patchType(type.id, input)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    });

    it("allows 10 active types; DELETE turns a type off", async (ctx) => {
      const off = await createType({ active: false });
      for (let i = 1; i < 10; i++) await createType({ title: `Вид ${i}` });
      expect(await why(ctx, () => createType())).toEqual(["VALIDATION_FAILED", "active", "tooMany"]);
      expect(await why(ctx, () => patchType(off.id, { active: true }))).toEqual(["VALIDATION_FAILED", "active", "tooMany"]);
      await w.ownerA.client.entities.delete("pack-type", type.id);
      expect(await w.ownerA.client.entities.get("pack-type", type.id)).toMatchObject({ active: false });
      expect(await patchType(off.id, { active: true })).toMatchObject({ active: true });
      const active = await w.ownerA.client.entities.list("pack-type", { filter: [{ field: "active", op: "eq", value: true }] as never });
      expect(active.items).toHaveLength(10);
    });
  });

  describe("pack.sell", () => {
    it("records the sale and shows the pack to staff and the guest", async () => {
      const { pack, entry } = await sell();
      expect(pack).toMatchObject({
        packTypeId: type.id, customerId, title: "10 кофе", units: 10, left: 10, price: coffee.price, status: "active", suggestedRefund: 160000, registerId: registerId(),
      });
      expect(pack.closedAt).toBeUndefined();
      expect(entry).toMatchObject({ packId: pack.id, kind: "sale", units: 10, amount: 160000, registerId: registerId(), staffId: pack.staffId });
      const shown = { id: pack.id, title: "10 кофе", units: 10, left: 10, price: coffee.price, status: "active", undo: { entryId: entry.id, kind: "sale", units: 10 } };
      expect(await packsOf()).toMatchObject([shown]);
      expect((await w.cashierA.client.registers.scans(registerId())).items[0]?.customer.packs).toMatchObject([shown]);
      const [mine] = await packsOf();
      expect(Math.abs(instant(mine?.undo?.until) - instant(entry.createdAt) - 10 * minute * 1000)).toBeLessThan(1000);
    });

    it("keeps the terms of the sale when the type changes", async () => {
      const { pack } = await sell();
      await patchType(type.id, { title: "Другое", units: 5, price: { amount: 100, currency: "RUB" } });
      expect(await get(pack.id)).toMatchObject({ title: "10 кофе", units: 10, price: coffee.price });
    });

    it("checks the Customer, the Register, the type and the terms in this order", async (ctx) => {
      const nope = { customerId: "cus_nope", registerId: "reg_nope", packTypeId: "pkt_nope", units: 3 };
      expect(await why(ctx, () => sell(nope))).toEqual(["NOT_FOUND"]);
      expect(await why(ctx, () => sell({ ...nope, customerId, registerId: registerId(1) }))).toEqual(["FORBIDDEN"]);
      expect(await why(ctx, () => sell({ registerId: registerId(0, w.b) }))).toEqual(["NOT_FOUND"]);
      expect(await why(ctx, () => sell({ packTypeId: "pkt_nope", units: 3 }))).toEqual(["NOT_FOUND"]);
      const foreign = await createType({}, w.ownerB);
      expect(await why(ctx, () => sell({ packTypeId: foreign.id }))).toEqual(["NOT_FOUND"]);
      expect(await why(ctx, () => sell({}, w.ownerB))).toEqual(["NOT_FOUND"]);
      expect(await why(ctx, () => sell({ units: 9 }))).toEqual(["VALIDATION_FAILED", "price", "changed"]);
      expect(await why(ctx, () => sell({ price: { amount: 159999, currency: "RUB" } }))).toEqual(["VALIDATION_FAILED", "price", "changed"]);
      await patchType(type.id, { active: false });
      expect(await why(ctx, () => sell({ units: 9 }))).toEqual(["VALIDATION_FAILED", "packTypeId", "inactive"]);
      expect(await packsOf()).toEqual([]);
    });

    it("allows 10 active packs per Customer", async (ctx) => {
      const ids: string[] = [];
      for (let i = 0; i < 10; i++) ids.push((await sell()).pack.id);
      expect(await why(ctx, () => sell())).toEqual(["VALIDATION_FAILED", "customerId", "tooMany"]);
      expect((await packsOf()).map((p) => p.id)).toEqual(ids); // oldest first
      await use(ids[0] ?? "", 10);
      await sell();
    });

    it("sells once when a request is repeated", async () => {
      const cashier = w.cashierA.with({ idempotencyKey: "pack-sell-replay-0001" });
      const first = await sell({}, cashier);
      expect(await sell({}, cashier)).toEqual(first);
      expect(await packsOf()).toHaveLength(1);
    });
  });

  describe("pack.use", () => {
    it("writes off units without a push-ready guest and closes an empty pack", async () => {
      const { pack } = await sell();
      const one = await use(pack.id);
      expect(one.pack).toMatchObject({ left: 9, status: "active", suggestedRefund: 144000 });
      expect(one.entry).toMatchObject({ kind: "use", units: -1, amount: 0, registerId: registerId() });
      const rest = await use(pack.id, 9);
      expect(rest.pack).toMatchObject({ left: 0, status: "used" });
      expect(rest.pack.closedAt).toBeDefined();
      expect(rest.pack.suggestedRefund).toBeUndefined();
      expect(await packsOf()).toMatchObject([{ id: pack.id, status: "used", left: 0, undo: { entryId: rest.entry.id, kind: "use", units: 9 } }]);
      await advance(10 * minute + 1);
      expect(await packsOf()).toEqual([]);
    });

    it("checks the pack, the Register, units, the status and what is left", async (ctx) => {
      const { pack } = await sell();
      expect(await why(ctx, () => use("ppk_nope", 0))).toEqual(["NOT_FOUND"]);
      expect(await why(ctx, () => use(pack.id, 1, w.ownerB, registerId(0, w.b)))).toEqual(["NOT_FOUND"]);
      expect(await why(ctx, () => use(pack.id, 1, w.cashierA, registerId(1)))).toEqual(["FORBIDDEN"]);
      expect(await why(ctx, () => use(pack.id, 0))).toEqual(["VALIDATION_FAILED", "units"]);
      expect(await refusal(ctx, () => use(pack.id, 11))).toMatchObject({ code: "INSUFFICIENT_BALANCE", status: 422, details: { balance: 10, cost: 11 } });
      await use(pack.id, 10);
      expect(await why(ctx, () => use(pack.id, 11))).toEqual(["VALIDATION_FAILED", "packId", "closed"]);
    });

    it("needs a Scan of this Register in the last 15 minutes", async (ctx) => {
      const { pack } = await sell();
      const noScan = ["VALIDATION_FAILED", "packId", "noScan"];
      expect(await why(ctx, () => use(pack.id, 1, w.ownerA, registerId(1)))).toEqual(noScan);
      await scanIn(w.a, w.guest, 1);
      await use(pack.id, 1, w.ownerA, registerId(1));
      await advance(15 * minute + 1);
      expect(await why(ctx, () => use(pack.id))).toEqual(noScan);
      expect((await get(pack.id)).left).toBe(9);
      // A lookup by Guest code counts as a Scan.
      const { code } = await w.guest.client.guest.code();
      await w.cashierA.client.registers.lookup(registerId(), { guestCode: code });
      expect((await use(pack.id)).pack.left).toBe(8);
    });

    it("gives the last unit once when two Registers write it off together", async () => {
      const { pack } = await sell();
      await use(pack.id, 9);
      const results = await Promise.allSettled([use(pack.id), use(pack.id, 1, w.ownerA)]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ details: { reason: "closed" } });
      expect(await get(pack.id)).toMatchObject({ left: 0, status: "used" });
    });

    it("notifies a guest with a Push subscription of a write-off only", async () => {
      const { pack } = await sell();
      await use(pack.id);
      expect(await notificationsAfterDispatch(customerId, "pack.used")).toHaveLength(0);
      await makePushReady(w.guest, w.a.businessId);
      await w.guest.client.guest.withdrawConsent(w.a.businessId);
      const { entry } = await use(pack.id, 2);
      const [n] = await waitForNotifications(customerId, 1, "pack.used");
      expect(n?.payload).toMatchObject({ title: "Кофейня A", body: "10 кофе: −2, осталось 7", url: `/cards/${w.a.businessId}`, businessId: w.a.businessId });
      await undo(entry.id);
      await sell();
      await refund(pack.id, 0);
      expect(await notificationsAfterDispatch(customerId, "pack.used")).toHaveLength(1);
    });
  });

  describe("pack.undo", () => {
    it("gives the units back and reopens a used pack", async () => {
      const { pack } = await sell();
      const last = await use(pack.id, 10);
      const { pack: open, entry } = await undo(last.entry.id);
      expect(open).toMatchObject({ left: 10, status: "active" });
      expect(open.closedAt).toBeUndefined();
      expect(entry).toMatchObject({ kind: "undo", units: 10, amount: 0, undoes: last.entry.id, registerId: registerId() });
    });

    it("undoes entries one by one, the sale last, and cancels the pack", async (ctx) => {
      const sale = await sell();
      const first = await use(sale.pack.id);
      const second = await use(sale.pack.id, 2);
      const notLast = ["VALIDATION_FAILED", "entryId", "notLast"];
      expect(await why(ctx, () => undo(first.entry.id))).toEqual(notLast);
      expect(await why(ctx, () => undo(sale.entry.id))).toEqual(notLast);
      const undone = await undo(second.entry.id);
      expect(await why(ctx, () => undo(second.entry.id))).toEqual(notLast);
      expect(await why(ctx, () => undo(undone.entry.id))).toEqual(notLast);
      await undo(first.entry.id);
      expect(await undo(sale.entry.id)).toMatchObject({ pack: { left: 0, status: "cancelled" }, entry: { kind: "undo", units: -10, amount: -160000, undoes: sale.entry.id } });
      expect(await why(ctx, () => undo(sale.entry.id))).toEqual(notLast);
      expect(await packsOf()).toEqual([]);
    });

    it("is possible for 10 minutes", async (ctx) => {
      const { pack, entry } = await sell();
      await advance(10 * minute + 1);
      expect(await why(ctx, () => undo(entry.id))).toEqual(["VALIDATION_FAILED", "entryId", "tooLate"]);
      expect((await packsOf())[0]).toMatchObject({ id: pack.id });
      expect((await packsOf())[0]?.undo).toBeUndefined();
    });

    it("is refused for another Location and another business", async (ctx) => {
      await scanIn(w.a, w.guest, 1);
      const { entry } = await sell({ registerId: registerId(1) }, w.ownerA);
      expect(await why(ctx, () => undo(entry.id))).toEqual(["FORBIDDEN"]);
      expect(await why(ctx, () => undo(entry.id, w.ownerB))).toEqual(["NOT_FOUND"]);
      expect(await why(ctx, () => undo("pen_nope"))).toEqual(["NOT_FOUND"]);
    });
  });

  describe("pack.refund", () => {
    it("records the money given back and closes the pack", async (ctx) => {
      const { pack } = await sell();
      await use(pack.id, 3);
      expect((await get(pack.id)).suggestedRefund).toBe(112000);
      const { pack: closed, entry } = await refund(pack.id, 100000);
      expect(closed).toMatchObject({ left: 0, status: "refunded", refundAmount: 100000 });
      expect(closed.suggestedRefund).toBeUndefined();
      expect(entry).toMatchObject({ kind: "refund", units: -7, amount: -100000 });
      expect(entry.registerId).toBeUndefined();
      expect(await packsOf()).toEqual([]);
      const isClosed = ["VALIDATION_FAILED", "packId", "closed"];
      expect(await why(ctx, () => refund(pack.id, 0))).toEqual(isClosed);
      expect(await why(ctx, () => use(pack.id))).toEqual(isClosed);
    });

    it("rounds the suggested amount up", async () => {
      type = await createType({ units: 3, price: { amount: 1000, currency: "RUB" } });
      const { pack } = await sell();
      expect((await use(pack.id, 2)).pack.suggestedRefund).toBe(334);
    });

    it("is for the Owner, from 0 to the price", async (ctx) => {
      const { pack } = await sell();
      expect(await why(ctx, () => refund("ppk_nope", 0, w.cashierA))).toEqual(["FORBIDDEN"]);
      expect(await why(ctx, () => refund(pack.id, 0, w.ownerB))).toEqual(["NOT_FOUND"]);
      expect(await why(ctx, () => refund(pack.id, 160001))).toEqual(["VALIDATION_FAILED", "amount"]);
      expect(await why(ctx, () => refund(pack.id, -1))).toEqual(["VALIDATION_FAILED", "amount"]);
      expect((await refund(pack.id, 0)).pack).toMatchObject({ status: "refunded", refundAmount: 0 });
    });
  });

  describe("entity prepaid-pack", () => {
    it("is read by the Owner of the business only and changed by commands only", async (ctx) => {
      const { id } = (await sell()).pack;
      const forbidden = [
        () => w.cashierA.client.entities.list("prepaid-pack"),
        () => get(id, w.cashierA),
        () => w.ownerA.client.entities.create("prepaid-pack", { attrs: {} } as never),
        () => w.ownerA.client.entities.update("prepaid-pack", id, { left: 9 } as never),
        () => w.ownerA.client.entities.delete("prepaid-pack", id),
      ];
      for (const fn of forbidden) expect(await why(ctx, fn)).toEqual(["FORBIDDEN"]);
      expect(await why(ctx, () => get(id, w.ownerB))).toEqual(["NOT_FOUND"]);
    });

    it("lists newest first and filters", async () => {
      const first = (await sell()).pack;
      await advance(1);
      const lunch = await createType({ title: "Обед" });
      const second = (await sell({ packTypeId: lunch.id })).pack;
      await refund(first.id, 0);
      const ids = async (...filter: object[]) => (await w.ownerA.client.entities.list("prepaid-pack", { filter } as never)).items.map((p) => (p as PrepaidPack).id);
      expect(await ids()).toEqual([second.id, first.id]);
      expect(await ids({ field: "status", op: "eq", value: "refunded" })).toEqual([first.id]);
      expect(await ids({ field: "packTypeId", op: "eq", value: lunch.id })).toEqual([second.id]);
      expect(await ids({ field: "customerId", op: "eq", value: customerId })).toHaveLength(2);
      expect(await ids({ field: "createdAt", op: "gte", value: second.createdAt })).toEqual([second.id]);
    });
  });

  describe("other parts of the protocol", () => {
    it("sends pack.changed to the Register and the guest", async () => {
      const feed = listen(w.cashierA, registerId());
      const mine = listenGuest(w.guest);
      try {
        await settle();
        const { pack, entry } = await sell();
        const data = {
          customer: { id: customerId, packs: [{ id: pack.id, left: 10 }] },
          pack: { id: pack.id, title: "10 кофе", units: 10, left: 10, status: "active" },
          entry: { id: entry.id, packId: pack.id, title: "10 кофе", kind: "sale", units: 10 },
        };
        expect((await feed.waitFor(ofType("pack.changed"))).data).toMatchObject(data);
        const seen = (await mine.waitFor(ofType("pack.changed"))).data;
        expect(seen).toMatchObject(data);
        for (const key of ["staffId", "registerId", "amount"]) expect(seen.entry).not.toHaveProperty(key);
        // A refund has no Register: only the guest hears about it.
        const before = feed.events.length;
        await refund(pack.id, 0);
        await mine.waitFor((e): e is Extract<typeof e, { type: "pack.changed" }> => e.type === "pack.changed" && e.data.pack.status === "refunded");
        await settle();
        expect(feed.events.slice(before)).toEqual([]);
      } finally {
        await feed.stop();
        await mine.stop();
      }
    });

    it("shows the guest the entries of their own card, newest first", async (ctx) => {
      const { pack } = await sell();
      const used = await use(pack.id, 2);
      await undo(used.entry.id);
      const entries = await history();
      expect(entries.map((e) => [e.kind, e.units, e.title])).toEqual([["undo", 2, "10 кофе"], ["use", -2, "10 кофе"], ["sale", 10, "10 кофе"]]);
      expect(Object.keys(entries[0] ?? {}).sort()).toEqual(["createdAt", "id", "kind", "packId", "title", "units"]);
      const other = new Actor("other");
      await scanIn(w.a, other);
      expect(await why(ctx, () => history(other))).toEqual(["NOT_FOUND"]);
    });

    it("does not touch balances, Operations, tiers or Accrual limits", async () => {
      w = await world(tiersProgram({}, { maxPerDay: 3 }), { planA: { features: ["tiers"] } });
      type = await createType();
      customerId = await scanIn(w.a, w.guest);
      const { pack } = await sell();
      await use(pack.id, 5);
      expect(await operationsOf(w.ownerA, customerId)).toHaveLength(0);
      expect((await cardOf()).balances[w.a.programId]?.["stamps"] ?? 0).toBe(0);
      const res = await w.cashierA.client.commands.accrualCreate({ customerId, programId: w.a.programId, counter: "stamps", amount: 3 });
      expect(res.bonuses ?? []).toHaveLength(0);
      expect((await get(pack.id)).left).toBe(5);
    });

    it("reports what is sold, given out, given back and still owed", async (ctx) => {
      w = await world(exampleProgram(), { planA: { features: ["export"] } });
      type = await createType();
      customerId = await scanIn(w.a, w.guest);
      const { pack } = await sell();
      await use(pack.id, 3);
      await refund((await sell()).pack.id, 50000);
      const byKind = await query(w.ownerA, { dataset: "packEntries", dimensions: ["kind"], measures: ["count", "sum:units", "sum:amount"], order: [{ field: "kind", dir: "asc" }] });
      expect(byKind.objects).toEqual([
        { kind: "refund", count: 1, "sum:units": -10, "sum:amount": -50000 },
        { kind: "sale", count: 2, "sum:units": 20, "sum:amount": 320000 },
        { kind: "use", count: 1, "sum:units": -3, "sum:amount": 0 },
      ]);
      const owed = await query(w.ownerA, { dataset: "packEntries", measures: ["sum:units"] });
      expect(owed.objects).toEqual([{ "sum:units": 7 }]);
      const atLocation = await query(w.ownerA, { dataset: "packEntries", measures: ["count"], filters: [{ field: "locationId", op: "eq", value: loc(w.a, 0).locationId }] });
      expect(atLocation.objects).toEqual([{ count: 3 }]);
      expect((await query(w.ownerB, { dataset: "packEntries", measures: ["count"] })).objects).toEqual([{ count: 0 }]);
      expect(await why(ctx, () => query(w.cashierA, { dataset: "packEntries", measures: ["count"] }))).toEqual(["FORBIDDEN"]);
      const exported = await w.ownerA.client.reports.exportJson({ dataset: "packEntries" });
      expect(exported.columns.map((c) => c.name)).toEqual(["id", "packId", "packTypeId", "customerId", "kind", "units", "amount", "staffId", "registerId", "locationId", "createdAt"]);
      expect(exported.rows).toHaveLength(4);
    });

    it("moves packs to the surviving Customer of a recovery merge", async () => {
      const phone = new Actor("phone");
      const phoneCustomer = await scanIn(w.a, phone);
      const bought = await sell({ customerId: phoneCustomer });
      const { pack: kept } = await sell();
      await recoverOn(phone);
      const survivor = (await cardOf(phone)).id;
      expect((await packsOf(phone)).map((p) => p.id).sort()).toEqual([bought.pack.id, kept.id].sort());
      expect(await get(bought.pack.id)).toMatchObject({ customerId: survivor, left: 10, status: "active" });
      expect(await history(phone, survivor)).toHaveLength(2);
      await scanIn(w.a, phone);
      expect((await use(bought.pack.id)).pack.left).toBe(9);
    });

    it("forfeits what is left when the guest deletes the data", async (ctx) => {
      const { pack } = await sell();
      const used = await use(pack.id, 3);
      const empty = (await sell()).pack;
      await use(empty.id, 10);
      await w.guest.client.guest.deleteData();
      const gone = await get(pack.id);
      expect(gone).toMatchObject({ left: 0, status: "forfeited" });
      expect(gone.closedAt).toBeDefined();
      expect((await get(empty.id)).status).toBe("used");
      expect(await why(ctx, () => undo(used.entry.id))).toEqual(["VALIDATION_FAILED", "entryId", "notLast"]);
      const lost = await query(w.ownerA, { dataset: "packEntries", dimensions: ["kind"], measures: ["sum:units", "sum:amount"], filters: [{ field: "kind", op: "eq", value: "forfeit" }] });
      expect(lost.objects).toEqual([{ kind: "forfeit", "sum:units": -7, "sum:amount": 0 }]);
    });

    it("works with every Program turned off", async () => {
      w = await world(exampleProgram());
      type = await createType();
      customerId = await scanIn(w.a, w.guest);
      await w.ownerA.client.entities.update("program", w.a.programId, { active: false });
      const cashier = await staff("cashier", w.a.businessId, "cashier");
      expect((await use((await sell({}, cashier)).pack.id, 1, cashier)).pack.left).toBe(9);
    });
  });
});
