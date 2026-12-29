import type { CodeBatch, CodeBatchLinks, ProgramConfig, ProtocolError } from "@nextcupfree/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import {
  Actor,
  advance,
  bagCode,
  exampleProgram,
  freshEmail,
  instant,
  lastEmail,
  listen,
  loc,
  operationsOf,
  pointsProgram,
  query,
  refusal,
  scanIn,
  settle,
  skipIfNotImplemented,
  staff,
  tiersProgram,
  world,
  type World,
  type WorldOptions,
} from "../support.ts";

const day = 86_400;
const ttlSeconds = 90 * day;
/** Real time passes between requests on top of the test clock. */
const slackMs = 5_000;
type Ctx = { skip: (note?: string) => never };

describe("bag codes", () => {
  let w: World;
  const setup = async (program: ProgramConfig = exampleProgram(), opts: WorldOptions = {}) => {
    w = await world(program, opts);
  };
  beforeEach(() => setup());

  const create = (count = 2, actor = w.ownerA, programId = w.a.programId, counter = "stamps") =>
    actor.client.commands.codeBatchCreate({ programId, counter, count });
  const cancel = (id: string, actor = w.ownerA) => actor.client.commands.codeBatchCancel({ codeBatchId: id });
  const get = async (id: string, actor = w.ownerA) => (await actor.client.entities.get("code-batch", id)) as CodeBatch;
  const use = (guest: Actor, link: string | undefined) => guest.client.guest.useBagCode({ code: bagCode(link) });
  const cardIn = async (guest: Actor, businessId = w.a.businessId) =>
    (await guest.client.guest.cards()).cards.find((c) => c.business.id === businessId)?.customer;
  const stampsIn = async (guest: Actor) => (await cardIn(guest))?.balances[w.a.programId]?.["stamps"] ?? 0;
  const kindsOf = async (customerId: string) => (await operationsOf(w.ownerA, customerId)).map((o) => (o as { kind: string }).kind).sort();
  const accrue = (customerId: string, amount: number) =>
    w.ownerA.client.commands.accrualCreate({ customerId, programId: w.a.programId, counter: "stamps", amount });
  /** Moves the clock; a staff session does not outlive a long jump, so the Owner signs in again. */
  const later = async (seconds: number) => {
    await advance(seconds);
    w.ownerA = await staff("ownerA-later", w.a.businessId, "owner");
  };
  /** The reason a code is refused with. */
  const reasonOf = async (ctx: Ctx, guest: Actor, link: string | undefined) => {
    const err = await refusal(ctx, () => use(guest, link));
    expect(err).toMatchObject({ code: "VALIDATION_FAILED", status: 400, details: { field: "code" } });
    return err.details["reason"];
  };
  const expectLimit = (err: ProtocolError, limit: string) =>
    expect(err).toMatchObject({ code: "LIMIT_EXCEEDED", status: 422, details: { limit, allowed: 0 } });

  describe("codeBatch.create", () => {
    it("issues codes for 90 days with a different link each", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const batch = await create(3);
        expect(batch).toMatchObject({ programId: w.a.programId, counter: "stamps", status: "active", issued: 3, used: 0 });
        expect(batch.cancelledAt).toBeUndefined();
        expect(new Set(batch.links.map(bagCode)).size).toBe(3);
        const gap = instant(batch.expiresAt) - instant(batch.createdAt) - ttlSeconds * 1000;
        expect(Math.abs(gap)).toBeLessThan(slackMs);
        // The links are only in the response of the command.
        expect(await get(batch.id)).not.toHaveProperty("links");
      }));

    it("is for the Owner only", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        expect(await refusal(ctx, () => create(0, w.cashierA, "prg_nope"))).toMatchObject({ code: "FORBIDDEN" });
      }));

    it("checks programId, counter, count and the quota in this order", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup(exampleProgram(), { planA: { quotas: { "bagCodes.max": 3 } } });
        const field = async (fn: () => Promise<unknown>) => {
          const err = await refusal(ctx, fn);
          expect(err.code).toBe("VALIDATION_FAILED");
          return err.details["field"];
        };
        expect(await field(() => create(0, w.ownerA, w.b.programId, "nope"))).toBe("programId");
        expect(await field(() => create(0, w.ownerA, w.a.programId, "nope"))).toBe("counter");
        expect(await field(() => create(0))).toBe("count");
        expect(await field(() => create(481))).toBe("count");
        expect(await refusal(ctx, () => create(4))).toMatchObject({ code: "QUOTA_EXCEEDED", status: 422, details: { quota: "bagCodes.max", limit: 3 } });
        expect((await w.ownerA.client.entities.list("code-batch")).items).toHaveLength(0);
        await w.ownerA.client.entities.update("program", w.a.programId, { active: false });
        expect(await field(() => create(1))).toBe("programId");
      }));

    it("refuses a counter with cashback", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup(pointsProgram());
        expect(await refusal(ctx, () => create(1, w.ownerA, w.a.programId, "points"))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "counter" } });
      }));

    it("issues 480 codes at once", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        expect(new Set((await create(480)).links).size).toBe(480);
      }));

    it("counts only unused codes of active batches toward bagCodes.max", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup(exampleProgram(), { planA: { quotas: { "bagCodes.max": 3 } } });
        const first = await create(3);
        await use(w.guest, first.links[0]);
        const second = await create(1); // 2 + 1
        expect(await refusal(ctx, () => create(1))).toMatchObject({ code: "QUOTA_EXCEEDED" });
        await cancel(first.id);
        await create(2); // 1 + 2
        expect(await refusal(ctx, () => create(1))).toMatchObject({ code: "QUOTA_EXCEEDED" });
        await later(ttlSeconds + 1);
        expect((await get(second.id)).status).toBe("expired");
        expect((await create(3)).links).toHaveLength(3);
      }));

    it("answers a replay with the same batch and new codes instead of the unused ones", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const owner = w.ownerA.with({ idempotencyKey: "code-batch-replay-0001" });
        const first = await create(3, owner);
        await use(w.guest, first.links[0]);
        const again = await create(3, owner);
        expect(again).toMatchObject({ id: first.id, expiresAt: first.expiresAt, issued: 3, used: 1 });
        expect(again.links).toHaveLength(2);
        const other = new Actor("other");
        expect(await reasonOf(ctx, other, first.links[1])).toBe("unknown");
        await use(other, again.links[0]);
        expect(await stampsIn(other)).toBe(1);
        await cancel(first.id);
        const closed: CodeBatchLinks = await create(3, owner);
        expect(closed).toMatchObject({ id: first.id, status: "cancelled", links: [] });
        expect((await w.ownerA.client.entities.list("code-batch")).items).toHaveLength(1);
      }));
  });

  describe("codeBatch.cancel", () => {
    it("stops the unused codes and keeps the Stamps", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const batch = await create(2);
        await use(w.guest, batch.links[0]);
        const done = await cancel(batch.id);
        expect(done).toMatchObject({ id: batch.id, status: "cancelled", issued: 2, used: 1 });
        expect(done.cancelledAt).toBeDefined();
        expect(await reasonOf(ctx, new Actor("other"), batch.links[1])).toBe("cancelled");
        expect(await stampsIn(w.guest)).toBe(1);
        expect(await refusal(ctx, () => cancel(batch.id))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "status" } });
      }));

    it("refuses an expired batch, a Cashier and another business", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const batch = await create(1);
        expect(await refusal(ctx, () => cancel(batch.id, w.cashierA))).toMatchObject({ code: "FORBIDDEN" });
        expect(await refusal(ctx, () => cancel(batch.id, w.ownerB))).toMatchObject({ code: "NOT_FOUND" });
        expect(await refusal(ctx, () => cancel("cbt_nope"))).toMatchObject({ code: "NOT_FOUND" });
        await later(ttlSeconds + 1);
        expect(await refusal(ctx, () => cancel(batch.id))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "status" } });
      }));
  });

  describe("entity code-batch", () => {
    it("is read by the Owner of the business only and changed by commands only", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const { id } = await create(1);
        const forbidden = [
          () => w.cashierA.client.entities.list("code-batch"),
          () => w.cashierA.client.entities.get("code-batch", id),
          () => w.ownerA.client.entities.create("code-batch", { attrs: {} } as never),
          () => w.ownerA.client.entities.update("code-batch", id, { issued: 9 } as never),
          () => w.ownerA.client.entities.delete("code-batch", id),
        ];
        for (const fn of forbidden) expect(await refusal(ctx, fn)).toMatchObject({ code: "FORBIDDEN" });
        expect(await refusal(ctx, () => get(id, w.ownerB))).toMatchObject({ code: "NOT_FOUND" });
        expect((await w.ownerB.client.entities.list("code-batch")).items).toHaveLength(0);
      }));

    it("filters by status, programId and createdAt", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const old = await create(1);
        await later(ttlSeconds + 1);
        const stopped = await create(1);
        await cancel(stopped.id);
        const live = await create(1);
        const ids = async (field: string, value: string, op = "eq") =>
          (await w.ownerA.client.entities.list("code-batch", { filter: [{ field, op, value }] as never })).items.map((b) => (b as CodeBatch).id).sort();
        expect(await ids("status", "active")).toEqual([live.id]);
        expect(await ids("status", "cancelled")).toEqual([stopped.id]);
        expect(await ids("status", "expired")).toEqual([old.id]);
        expect(await ids("programId", w.a.programId)).toHaveLength(3);
        expect(await ids("createdAt", stopped.createdAt, "gte")).toEqual([stopped.id, live.id].sort());
      }));
  });

  describe("using a code", () => {
    it("creates a guest and a Customer with Welcome Stamps and adds 1", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup(exampleProgram({ welcome: 2 }));
        const batch = await create(2);
        const res = await use(w.guest, batch.links[0]);
        expect(w.guest.has("ncf_device")).toBe(true);
        expect(res.businessId).toBe(w.a.businessId);
        expect(res.cards).toHaveLength(1);
        const customer = res.cards[0]?.customer;
        expect(customer?.balances[w.a.programId]?.["stamps"]).toBe(3);
        expect(await get(batch.id)).toMatchObject({ used: 1, issued: 2, status: "active" });
        const ops = await operationsOf(w.ownerA, customer?.id ?? "");
        expect(await kindsOf(customer?.id ?? "")).toEqual(["bagCode", "welcome"]);
        const op = ops.find((o) => (o as { kind: string }).kind === "bagCode") as { amount: number; staffId?: string; registerId?: string };
        expect(op).toMatchObject({ amount: 1, counter: "stamps", programId: w.a.programId });
        expect(op.staffId).toBeUndefined();
        expect(op.registerId).toBeUndefined();
        // A later scan finds the same Customer: no second welcome.
        expect(await scanIn(w.a, w.guest)).toBe(customer?.id);
        expect(await stampsIn(w.guest)).toBe(3);
      }));

    it("adds to the existing card and keeps the cards of other businesses", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const cid = await scanIn(w.a, w.guest);
        await scanIn(w.b, w.guest);
        await accrue(cid, 2);
        const res = await use(w.guest, (await create(1)).links[0]);
        expect(res.cards).toHaveLength(2);
        expect((await cardIn(w.guest))?.id).toBe(cid);
        expect(await stampsIn(w.guest)).toBe(3);
      }));

    it("answers the same guest again without a second Stamp and refuses another guest", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const batch = await create(1);
        await use(w.guest, batch.links[0]);
        await cancel((await create(1)).id); // another batch changes nothing
        expect((await use(w.guest, batch.links[0])).businessId).toBe(w.a.businessId);
        expect(await stampsIn(w.guest)).toBe(1);
        const other = new Actor("other");
        expect(await reasonOf(ctx, other, batch.links[0])).toBe("used");
        expect(other.has("ncf_device")).toBe(false);
        expect((await get(batch.id)).used).toBe(1);
      }));

    it("gives a code to exactly one of two guests at the same time", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const batch = await create(1);
        const results = await Promise.allSettled([use(new Actor("one"), batch.links[0]), use(new Actor("two"), batch.links[0])]);
        expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
        const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
        expect(lost.reason).toMatchObject({ code: "VALIDATION_FAILED", details: { reason: "used" } });
      }));

    it("refuses an unknown and an expired code without creating a guest", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const batch = await create(1);
        expect(await reasonOf(ctx, w.guest, "http://guest.example/bag?code=xxxxxxxxxxxxxxxx")).toBe("unknown");
        await later(ttlSeconds + 1);
        expect(await reasonOf(ctx, w.guest, batch.links[0])).toBe("expired");
        expect(w.guest.has("ncf_device")).toBe(false);
      }));

    it("refuses while the Program is off and works again after", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const batch = await create(1);
        await w.ownerA.client.entities.update("program", w.a.programId, { active: false });
        expect(await reasonOf(ctx, w.guest, batch.links[0])).toBe("program");
        await w.ownerA.client.entities.update("program", w.a.programId, { active: true });
        await use(w.guest, batch.links[0]);
        expect(await stampsIn(w.guest)).toBe(1);
      }));
  });

  describe("limits", () => {
    it("refuses a full card and keeps the code", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup(exampleProgram({ maxPerOperation: 6, maxPerDay: 20 }));
        const cid = await scanIn(w.a, w.guest);
        await accrue(cid, 6);
        const batch = await create(1);
        const err = await refusal(ctx, () => use(w.guest, batch.links[0]));
        expectLimit(err, "carryOver");
        expect(err.details["retryAfterSeconds"]).toBeUndefined();
        expect((await get(batch.id)).used).toBe(0);
        await use(new Actor("other"), batch.links[0]);
      }));

    it("counts accruals and codes together against maxPerDay", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup(exampleProgram({ maxPerDay: 3, cooldownMinutes: 60 }));
        const cid = await scanIn(w.a, w.guest);
        await accrue(cid, 2);
        const batch = await create(2);
        await use(w.guest, batch.links[0]); // the cooldown is not checked
        const err = await refusal(ctx, () => use(w.guest, batch.links[1]));
        expectLimit(err, "maxPerDay");
        const retry = err.details["retryAfterSeconds"] as number;
        expect(retry).toBeGreaterThan(day - 60);
        expect(retry).toBeLessThanOrEqual(day);
        await later(day + 1);
        await use(w.guest, batch.links[1]);
        expect(await stampsIn(w.guest)).toBe(4);
      }));

    it("does not count codes toward the limits of a staff accrual", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup(exampleProgram({ maxPerDay: 2, cooldownMinutes: 60 }));
        const batch = await create(2);
        for (const link of batch.links) await use(w.guest, link);
        await accrue((await cardIn(w.guest))?.id ?? "", 2);
        expect(await stampsIn(w.guest)).toBe(4);
      }));

    it("allows 5 codes in 24 hours when the Program has no maxPerDay", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup({ ...exampleProgram(), counters: { stamps: { carryOver: true } } });
        const batch = await create(6);
        for (const link of batch.links.slice(0, 5)) await use(w.guest, link);
        const err = await refusal(ctx, () => use(w.guest, batch.links[5]));
        expectLimit(err, "bagCodesPerDay");
        expect(err.details["retryAfterSeconds"]).toBeGreaterThan(day - 60);
        await later(day + 1);
        await use(w.guest, batch.links[5]);
        expect(await stampsIn(w.guest)).toBe(6);
      }));
  });

  describe("other parts of the protocol", () => {
    it("gives no server bonuses and does not raise the Tier", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        await setup(tiersProgram({}, { maxPerDay: 20 }), { planA: { features: ["tiers"] } });
        const batch = await create(3);
        for (const link of batch.links) await use(w.guest, link);
        const cid = (await cardIn(w.guest))?.id ?? "";
        expect(await kindsOf(cid)).toEqual(["bagCode", "bagCode", "bagCode"]);
        const res = await accrue(cid, 1);
        expect(res.bonuses ?? []).toHaveLength(0); // three codes are not visits
      }));

    it("sends nothing to the registers", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const batch = await create(1);
        const { registerId } = loc(w.a, 0);
        await scanIn(w.a, w.guest);
        const feed = listen(w.cashierA, registerId);
        try {
          await settle();
          const before = feed.events.length;
          await use(w.guest, batch.links[0]);
          await settle();
          expect(feed.events.slice(before)).toEqual([]);
        } finally {
          await feed.stop();
        }
      }));

    it("counts the bagCode Operation in reports", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const batch = await create(2);
        await use(w.guest, batch.links[0]);
        await use(new Actor("other"), batch.links[1]);
        const { objects } = await query(w.ownerA, {
          dataset: "operations",
          measures: ["count", "sum:amount"],
          filters: [{ field: "kind", op: "eq", value: "bagCode" }],
        });
        expect(objects).toEqual([{ count: 2, "sum:amount": 2 }]);
      }));

    it("still belongs to the guest after a recovery merge", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const batch = await create(1);
        await use(w.guest, batch.links[0]);
        const email = freshEmail("guest");
        await w.guest.client.guest.recovery.requestEmail({ email });
        await w.guest.client.guest.recovery.verifyEmail({ token: (await lastEmail(email, "guest-recovery")).token });
        const phone = new Actor("phone");
        await scanIn(w.a, phone);
        await phone.client.guest.recovery.requestEmail({ email });
        await phone.client.guest.recovery.verifyEmail({ token: (await lastEmail(email, "guest-recovery")).token });
        await use(phone, batch.links[0]);
        expect(await stampsIn(phone)).toBe(1);
      }));

    it("stays used after the guest deletes the data", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const batch = await create(1);
        await use(w.guest, batch.links[0]);
        await w.guest.client.guest.deleteData();
        expect(await reasonOf(ctx, new Actor("other"), batch.links[0])).toBe("used");
        expect(await get(batch.id)).toMatchObject({ used: 1 });
      }));
  });
});
