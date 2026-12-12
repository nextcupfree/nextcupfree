import type { Feedback } from "@nextcupfree/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import {
  Actor, advance, loc, lowRatingEmails, protocolError, query, refusal, scanIn, skipIfNotImplemented, staff, staffWithEmail, waitForLowRatingEmails, world, type World,
} from "../support.ts";

const day = 86_400;

describe("feedback to the Owner", () => {
  let w: World;
  let customerId: string;
  beforeEach(async () => {
    w = await world();
    customerId = await scanIn(w.a, w.guest, 1);
  });

  const send = (rating: number, text?: string, guest = w.guest, id = customerId) =>
    guest.client.guest.sendFeedback(id, text === undefined ? { rating } : { rating, text });
  const list = async (filter?: Parameters<typeof w.ownerA.client.entities.list>[1]) =>
    (await w.ownerA.client.entities.list("feedback", filter)).items as Feedback[];
  /** Moves the clock; staff sessions do not outlive a long jump, so the Owner signs in again. */
  const later = async (seconds: number) => {
    await advance(seconds);
    w.ownerA = await staff("ownerA-later", w.a.businessId, "owner");
  };

  it("keeps a rating with trimmed text and the Location of the latest scan", async (ctx) => {
    const created = await skipIfNotImplemented(ctx, () => send(4, "  Вкусно,\nно долго  "));
    expect(created.id).toMatch(/^fbk_/);
    const [item] = await list();
    expect(item).toMatchObject({
      id: created.id,
      customerId,
      rating: 4,
      text: "Вкусно,\nно долго",
      locationId: loc(w.a, 1).locationId,
      createdAt: created.createdAt,
    });
    expect(item).not.toHaveProperty("readAt");
  });

  it("drops empty text", async (ctx) => {
    await skipIfNotImplemented(ctx, () => send(5, "   "));
    const [item] = await list();
    expect(item).not.toHaveProperty("text");
  });

  it("refuses bad ratings, long text and control characters", async (ctx) => {
    await skipIfNotImplemented(ctx, () => send(3));
    await later(day);
    expect(await refusal(ctx, () => send(0))).toMatchObject({ code: "VALIDATION_FAILED" });
    expect(await refusal(ctx, () => send(6))).toMatchObject({ code: "VALIDATION_FAILED" });
    expect(await refusal(ctx, () => send(3, "я".repeat(1001)))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "text" } });
    expect(await refusal(ctx, () => send(3, "bell\u0007"))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "text" } });
    expect(await list()).toHaveLength(1);
  });

  it("accepts one Feedback per Customer in a rolling 24 hours", async (ctx) => {
    await skipIfNotImplemented(ctx, () => send(2));
    const err = await refusal(ctx, () => send(3));
    expect(err).toMatchObject({ code: "LIMIT_EXCEEDED", details: { limit: "feedback" } });
    expect(Number(err.details["retryAfterSeconds"])).toBeGreaterThan(0);
    await later(day + 1);
    await send(3);
    expect((await list()).map((f) => f.rating)).toEqual([3, 2]);
  });

  it("is NOT_FOUND for another guest's Customer and needs a device", async (ctx) => {
    const other = new Actor("other");
    await scanIn(w.a, other);
    expect(await refusal(ctx, () => send(5, undefined, other))).toMatchObject({ code: "NOT_FOUND" });
    expect(await refusal(ctx, () => send(5, undefined, new Actor("nobody")))).toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it("is for the Owner only: Cashiers and other businesses cannot read it", async (ctx) => {
    const { id } = await skipIfNotImplemented(ctx, () => send(1, "Кассир грубил"));
    expect((await protocolError(() => w.cashierA.client.entities.list("feedback"))).code).toBe("FORBIDDEN");
    expect((await protocolError(() => w.cashierA.client.entities.get("feedback", id))).code).toBe("FORBIDDEN");
    expect((await w.ownerB.client.entities.list("feedback")).items).toEqual([]);
    expect((await protocolError(() => w.ownerB.client.entities.get("feedback", id))).code).toBe("NOT_FOUND");
  });

  it("is created only by guests", async (ctx) => {
    await skipIfNotImplemented(ctx, () => send(5));
    const err = await protocolError(() => w.ownerA.client.entities.create("feedback", { attrs: {} } as never));
    expect(err.code).toBe("FORBIDDEN");
  });

  it("is marked read once and filtered by readAt", async (ctx) => {
    const { id } = await skipIfNotImplemented(ctx, () => send(4));
    await later(day + 1);
    await send(5);
    const read = (await w.ownerA.client.entities.update("feedback", id, { read: true })) as Feedback;
    expect(read.readAt).toBeDefined();
    await advance(60);
    const again = (await w.ownerA.client.entities.update("feedback", id, { read: true })) as Feedback;
    expect(again.readAt).toBe(read.readAt);
    expect(await refusal(ctx, () => w.ownerA.client.entities.update("feedback", id, { read: false } as never))).toMatchObject({
      code: "VALIDATION_FAILED",
    });
    const unread = await list({ filter: [{ field: "readAt", op: "exists", value: false }] });
    expect(unread.map((f) => f.rating)).toEqual([5]);
    const seen = await list({ filter: [{ field: "readAt", op: "exists" }] });
    expect(seen.map((f) => f.id)).toEqual([id]);
  });

  it("lists newest first", async (ctx) => {
    await skipIfNotImplemented(ctx, () => send(1));
    const second = new Actor("second");
    const secondId = await scanIn(w.a, second);
    await advance(60);
    await send(5, undefined, second, secondId);
    expect((await list()).map((f) => f.rating)).toEqual([5, 1]);
  });

  it("can be deleted by the Owner", async (ctx) => {
    const { id } = await skipIfNotImplemented(ctx, () => send(2));
    await w.ownerA.client.entities.delete("feedback", id);
    expect((await protocolError(() => w.ownerA.client.entities.get("feedback", id))).code).toBe("NOT_FOUND");
  });

  it("is deleted with the guest's data", async (ctx) => {
    await skipIfNotImplemented(ctx, () => send(3, "Моё мнение"));
    await w.guest.client.guest.deleteData();
    expect(await list()).toEqual([]);
  });

  it("keeps the reasons in the protocol order and refuses unknown or repeated ones", async (ctx) => {
    const rate = (reasons: unknown) => w.guest.client.guest.sendFeedback(customerId, { rating: 2, reasons } as never);
    for (const bad of [["music"], ["taste", "taste"], "taste"]) {
      expect(await refusal(ctx, () => rate(bad)), JSON.stringify(bad)).toMatchObject({ code: "VALIDATION_FAILED" });
    }
    expect((await refusal(ctx, () => rate(["taste", "price", "taste"]))).details).toMatchObject({ field: "reasons.2" });
    await rate(["price", "taste", "speed"]);
    expect((await list())[0]?.reasons).toEqual(["taste", "speed", "price"]);
    await later(day + 1);
    await rate([]);
    expect((await list())[0]).not.toHaveProperty("reasons");
  });

  it("names the Cashier of the latest accrual within 24 hours", async (ctx) => {
    const cashierId = (await w.cashierA.client.auth.session()).staff.id;
    const ownerId = (await w.ownerA.client.auth.session()).staff.id;
    const accrue = (by: Actor, id: string) =>
      by.client.commands.accrualCreate({ customerId: id, programId: w.a.programId, counter: "stamps", amount: 1, registerId: loc(w.a, 0).registerId });
    await skipIfNotImplemented(ctx, () => send(5));
    expect((await list())[0]).not.toHaveProperty("staffId"); // a Scan without an accrual

    const second = new Actor("second");
    const secondId = await scanIn(w.a, second);
    await accrue(w.ownerA, secondId);
    await advance(1);
    await accrue(w.cashierA, secondId);
    await advance(1);
    await send(4, undefined, second, secondId);
    expect((await list())[0]).toMatchObject({ customerId: secondId, staffId: cashierId });
    expect((await list({ filter: [{ field: "staffId", op: "eq", value: cashierId }] })).map((f) => f.customerId)).toEqual([secondId]);
    expect(await list({ filter: [{ field: "staffId", op: "eq", value: ownerId }] })).toEqual([]);

    await later(day + 60);
    await send(3, undefined, second, secondId);
    expect((await list())[0]).not.toHaveProperty("staffId"); // the accrual is too old
    expect((await list())).toHaveLength(3);
  });

  it("is resolved once, reopened, and keeps the Owner's note", async (ctx) => {
    const { id } = await skipIfNotImplemented(ctx, () => send(2));
    const update = async (patch: Record<string, unknown>) => (await w.ownerA.client.entities.update("feedback", id, patch as never)) as Feedback;
    const resolved = await update({ resolved: true });
    expect(resolved.resolvedAt).toBeDefined();
    expect(resolved.readAt).toBe(resolved.resolvedAt);
    await advance(60);
    expect((await update({ resolved: true })).resolvedAt).toBe(resolved.resolvedAt);
    expect((await list({ filter: [{ field: "resolvedAt", op: "exists" }] })).map((f) => f.id)).toEqual([id]);

    const reopened = await update({ resolved: false });
    expect(reopened).not.toHaveProperty("resolvedAt");
    expect(reopened.readAt).toBe(resolved.readAt);
    expect((await list({ filter: [{ field: "resolvedAt", op: "exists", value: false }] })).map((f) => f.id)).toEqual([id]);

    expect((await update({ note: "  Позвонили,\nизвинились " })).note).toBe("Позвонили,\nизвинились");
    expect((await update({ read: true })).note).toBe("Позвонили,\nизвинились");
    expect(await update({ note: null })).not.toHaveProperty("note");
    expect(await update({ read: true, resolved: true, note: "Да" })).toMatchObject({ note: "Да" });
  });

  it("refuses an empty or wrong patch and changes nothing of it", async (ctx) => {
    const { id } = await skipIfNotImplemented(ctx, () => send(2));
    for (const bad of [{}, { resolved: null }, { resolved: "yes" }, { rating: 5 }, { resolved: true, rating: 5 }]) {
      expect(await refusal(ctx, () => w.ownerA.client.entities.update("feedback", id, bad as never)), JSON.stringify(bad)).toMatchObject({ code: "VALIDATION_FAILED" });
    }
    for (const note of ["", " \n ", "я".repeat(1001), "bell\u0007"]) {
      const err = await refusal(ctx, () => w.ownerA.client.entities.update("feedback", id, { resolved: true, note }));
      expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "note" } });
    }
    expect((await list())[0]).not.toHaveProperty("resolvedAt");
    const cashier = await refusal(ctx, () => w.cashierA.client.entities.update("feedback", id, { resolved: true }));
    expect(cashier).toMatchObject({ code: "FORBIDDEN" });
  });

  it("is counted by reports: ratings, Locations, Cashiers and reasons", async (ctx) => {
    const cashierId = (await w.cashierA.client.auth.session()).staff.id;
    const second = new Actor("second");
    const secondId = await scanIn(w.a, second);
    await w.cashierA.client.commands.accrualCreate({ customerId: secondId, programId: w.a.programId, counter: "stamps", amount: 1, registerId: loc(w.a, 0).registerId });
    await skipIfNotImplemented(ctx, () => w.guest.client.guest.sendFeedback(customerId, { rating: 5, reasons: ["taste"], text: "Вкусно" }));
    await second.client.guest.sendFeedback(secondId, { rating: 2, reasons: ["speed", "taste"] });

    const { rows } = await query(w.ownerA, { dataset: "feedback", measures: ["count", "avg:rating", "sum:rating"] });
    expect(rows).toEqual([[2, 3.5, 7]]);
    const byLocation = await query(w.ownerA, { dataset: "feedback", dimensions: ["locationId"], measures: ["avg:rating"] });
    expect(Object.fromEntries(byLocation.rows as [string, number][])).toEqual({ [loc(w.a, 1).locationId]: 5, [loc(w.a, 0).locationId]: 2 });
    const byCashier = await query(w.ownerA, { dataset: "feedback", dimensions: ["staffId"], measures: ["count"] });
    expect(byCashier.rows).toEqual([[cashierId, 1], [null, 1]]);
    const withText = await query(w.ownerA, { dataset: "feedback", filters: [{ field: "text", op: "exists" }] });
    expect(withText.rows).toEqual([[1]]);
    const reasons = await query(w.ownerA, { dataset: "feedbackReasons", dimensions: ["reason"], measures: ["count", "avg:rating"] });
    expect(reasons.rows).toEqual([["speed", 1, 2], ["taste", 2, 3.5]]);
    const complaints = await query(w.ownerA, { dataset: "feedbackReasons", dimensions: ["reason"], filters: [{ field: "rating", op: "lte", value: 3 }] });
    expect(complaints.rows).toEqual([["speed", 1], ["taste", 1]]);

    expect((await query(w.ownerB, { dataset: "feedback" })).rows).toEqual([[0]]);
    expect((await query(w.ownerB, { dataset: "feedbackReasons" })).rows).toEqual([[0]]);
    for (const dataset of ["feedback", "feedbackReasons"]) {
      expect((await refusal(ctx, () => w.cashierA.client.reports.query({ dataset }))).code).toBe("FORBIDDEN");
      expect(await refusal(ctx, () => w.ownerA.client.reports.query({ dataset, dimensions: ["note"] }))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "dimensions.0" } });
    }
    // Unlike other datasets, a deleted guest's Feedback leaves both.
    await second.client.guest.deleteData();
    expect((await query(w.ownerA, { dataset: "feedback" })).rows).toEqual([[1]]);
    expect((await query(w.ownerA, { dataset: "feedbackReasons" })).rows).toEqual([[1]]);
  });

  describe("emails about low ratings", () => {
    const rate = async (rating: number) => {
      const guest = new Actor(`guest-${rating}`);
      const id = await scanIn(w.a, guest);
      return (await guest.client.guest.sendFeedback(id, { rating })).id;
    };
    const setting = (actor: Actor, id: string, body: Record<string, unknown>) => actor.client.entities.update("staff", id, body as never);

    it("go to every Owner with an address, at most one per hour, without a token", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const anna = await staffWithEmail(w.ownerA, "anna", "owner");
        const ben = await staffWithEmail(w.ownerA, "ben", "owner");
        const cashier = await staffWithEmail(w.ownerA, "kassa", "cashier");
        await setting(ben.actor, ben.staffId, { lowRatingEmails: false });
        await rate(4);
        await rate(3);
        const [first] = await waitForLowRatingEmails(anna.email, 1);
        expect(first).not.toHaveProperty("token");
        // Within the hour nothing more is sent; the read one is left out later.
        const read = await rate(1);
        await advance(1800);
        await new Promise((r) => setTimeout(r, 2500));
        expect(await lowRatingEmails(anna.email)).toHaveLength(1);
        await w.ownerA.client.entities.update("feedback", read, { read: true });
        await advance(1801);
        await new Promise((r) => setTimeout(r, 2500));
        expect(await lowRatingEmails(anna.email)).toHaveLength(1);
        await rate(2);
        await waitForLowRatingEmails(anna.email, 2);
        expect(await lowRatingEmails(ben.email)).toEqual([]);
        expect(await lowRatingEmails(cashier.email)).toEqual([]);
      }));

    it("are an Owner's own setting, on by default", (ctx) =>
      skipIfNotImplemented(ctx, async () => {
        const ownerId = (await w.ownerA.client.auth.session()).staff.id;
        const cashierId = (await w.cashierA.client.auth.session()).staff.id;
        const second = await staffWithEmail(w.ownerA, "second", "owner");
        const own = async () => (await w.ownerA.client.entities.get("staff", ownerId)) as { lowRatingEmails?: boolean };
        expect((await own()).lowRatingEmails).toBe(true);
        expect((await w.ownerA.client.auth.session()).staff.lowRatingEmails).toBe(true);
        for (const id of [cashierId, second.staffId]) expect(await w.ownerA.client.entities.get("staff", id)).not.toHaveProperty("lowRatingEmails");
        expect((await w.cashierA.client.auth.session()).staff).not.toHaveProperty("lowRatingEmails");

        await setting(w.ownerA, ownerId, { lowRatingEmails: false });
        await setting(w.ownerA, ownerId, { displayName: "Владелец" });
        expect((await own()).lowRatingEmails).toBe(false);
        expect(await refusal(ctx, () => setting(w.ownerA, ownerId, { lowRatingEmails: null }))).toMatchObject({ code: "VALIDATION_FAILED" });
        expect(await refusal(ctx, () => setting(w.cashierA, cashierId, { lowRatingEmails: false }))).toMatchObject({ code: "FORBIDDEN" });
        for (const id of [cashierId, second.staffId]) {
          const before = await w.ownerA.client.entities.get("staff", id);
          expect(await refusal(ctx, () => setting(w.ownerA, id, { lowRatingEmails: false, displayName: "Новое имя" }))).toMatchObject({ code: "FORBIDDEN" });
          expect(await w.ownerA.client.entities.get("staff", id)).toEqual(before);
        }
      }));
  });
});
