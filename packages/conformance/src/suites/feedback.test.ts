import type { Feedback } from "@nextcupfree/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import { Actor, advance, loc, protocolError, refusal, scanIn, skipIfNotImplemented, staff, world, type World } from "../support.ts";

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
});
