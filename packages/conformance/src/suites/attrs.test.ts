import { beforeEach, describe, expect, it } from "vitest";
import { Actor, refusal, scanIn, skipIfNotImplemented, world, type World } from "../support.ts";

describe("attrs", () => {
  let w: World;
  let cid: string;
  beforeEach(async () => {
    w = await world();
    cid = await scanIn(w.a, w.guest);
  });

  const patch = (actor: Actor, scope: "client" | "staff" | "owner" | "public", data: Record<string, unknown>) =>
    actor.client.entities.patchAttrs("customer", cid, { scope, patch: data });
  const stored = async (actor: Actor = w.ownerA) => ((await actor.client.entities.get("customer", cid)) as { attrs?: Record<string, unknown> }).attrs;
  const guestCard = async () => (await w.guest.client.guest.cards()).cards[0]?.customer;

  it("lets each role write only its scopes", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await w.guest.client.guest.patchAttrs(cid, { patch: { nickname: "Аня" } });
      await patch(w.cashierA, "staff", { note: "без сахара" });
      await patch(w.ownerA, "staff", { since: 2026 });
      await patch(w.ownerA, "owner", { segment: "vip" });
      await patch(w.ownerA, "public", { tier: "gold" });

      for (const scope of ["owner", "public"] as const) {
        expect(await refusal(ctx, () => patch(w.cashierA, scope, { x: 1 }))).toMatchObject({ code: "FORBIDDEN", status: 403 });
      }
      for (const actor of [w.cashierA, w.ownerA]) {
        expect(await refusal(ctx, () => patch(actor, "client", { nickname: "x" }))).toMatchObject({ code: "FORBIDDEN" });
      }

      expect(await stored()).toMatchObject({
        client: { nickname: "Аня" }, staff: { note: "без сахара", since: 2026 }, owner: { segment: "vip" }, public: { tier: "gold" },
      });
    }));

  it("shows each role only the scopes it may read", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await w.guest.client.guest.patchAttrs(cid, { patch: { nickname: "Аня" } });
      await patch(w.ownerA, "staff", { note: "без сахара" });
      await patch(w.ownerA, "owner", { segment: "vip" });
      await patch(w.ownerA, "public", { tier: "gold" });

      expect(await stored(w.cashierA)).toEqual({ client: { nickname: "Аня" }, staff: { note: "без сахара" }, public: { tier: "gold" } });
      expect((await guestCard())?.attrs).toEqual({ client: { nickname: "Аня" }, public: { tier: "gold" } });
    }));

  it("lets the guest write only the client scope of their own Customer", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const stranger = new Actor("stranger");
      await scanIn(w.b, stranger);
      expect(await refusal(ctx, () => stranger.client.guest.patchAttrs(cid, { patch: { nickname: "x" } }))).toMatchObject({ code: "NOT_FOUND" });
      expect(await refusal(ctx, () => patch(w.guest, "client", { nickname: "x" }))).toMatchObject({ code: "UNAUTHENTICATED" });
    }));

  it("applies a JSON Merge Patch within one scope", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await patch(w.ownerA, "owner", { a: 1, nested: { x: 1, y: 2 }, list: [1, 2] });
      const after = await patch(w.ownerA, "owner", { a: null, nested: { y: null, z: 3 }, list: [3] });
      expect(after["owner"]).toEqual({ nested: { x: 1, z: 3 }, list: [3] });
      await patch(w.ownerA, "public", { kept: true });
      expect(await stored()).toEqual({ owner: { nested: { x: 1, z: 3 }, list: [3] }, public: { kept: true } });
    }));

  it("validates writes against a registered schema but not stored data", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await patch(w.ownerA, "owner", { segment: 42 });
      const schema = { type: "object", properties: { segment: { type: "string", enum: ["vip", "regular"] } } };
      const saved = await w.ownerA.client.entitySchemas.put("customer", { scopes: { owner: schema } });
      expect(saved).toMatchObject({ kind: "customer", scopes: { owner: schema } });
      expect(await w.ownerA.client.entitySchemas.get("customer")).toMatchObject({ kind: "customer", scopes: { owner: schema } });
      expect((await stored())?.["owner"]).toEqual({ segment: 42 });

      expect(await refusal(ctx, () => patch(w.ownerA, "owner", { segment: "gold" }))).toMatchObject({
        code: "VALIDATION_FAILED",
        status: 400,
        details: { field: "attrs.owner.segment" },
      });
      await expect(patch(w.ownerA, "owner", { segment: "vip" })).resolves.toMatchObject({ owner: { segment: "vip" } });
      await patch(w.ownerA, "staff", { anything: [1, 2, 3] });

      expect(await refusal(ctx, () => w.cashierA.client.entitySchemas.put("customer", { scopes: {} }))).toMatchObject({ code: "FORBIDDEN" });
      expect(await refusal(ctx, () => w.ownerA.client.entitySchemas.put("customer", { scopes: { owner: { type: "no-such-type" } } }))).toMatchObject({
        code: "VALIDATION_FAILED",
      });
      await w.ownerA.client.entitySchemas.delete("customer");
      expect(await refusal(ctx, () => w.ownerA.client.entitySchemas.get("customer"))).toMatchObject({ code: "NOT_FOUND" });
      await expect(patch(w.ownerA, "owner", { segment: "gold" })).resolves.toBeDefined();
    }));

  it("keeps schemas per business", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      await w.ownerA.client.entitySchemas.put("customer", { scopes: { owner: { type: "object", maxProperties: 0 } } });
      expect(await refusal(ctx, () => w.ownerB.client.entitySchemas.get("customer"))).toMatchObject({ code: "NOT_FOUND" });
    }));

  it("isolates attrs and schemas between businesses", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      expect(await refusal(ctx, () => patch(w.ownerB, "owner", { segment: "vip" }))).toMatchObject({ code: "NOT_FOUND", status: 404 });
      const schema = { type: "object", properties: { segment: { type: "string" } } };
      await w.ownerA.client.entitySchemas.put("customer", { scopes: { owner: schema } });
      await w.ownerB.client.entitySchemas.put("customer", { scopes: { owner: { type: "object", maxProperties: 0 } } });
      await w.ownerB.client.entitySchemas.delete("customer");
      expect(await w.ownerA.client.entitySchemas.get("customer")).toMatchObject({ kind: "customer", scopes: { owner: schema } });
      expect(await refusal(ctx, () => w.ownerB.client.entitySchemas.delete("customer"))).toMatchObject({ code: "NOT_FOUND" });
    }));

  it("validates custom x-* kinds against their schema", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const schema = { type: "object", properties: { items: { type: "array", items: { type: "string" } } } };
      await w.ownerA.client.entitySchemas.put("x-menu", { scopes: { public: schema } });
      expect(await refusal(ctx, () => w.ownerA.client.entities.create("x-menu", { attrs: { public: { items: "латте" } } }))).toMatchObject({
        code: "VALIDATION_FAILED",
      });
      const menu = (await w.ownerA.client.entities.create("x-menu", { attrs: { public: { items: ["латте"] } } })) as { id: string };
      expect(await refusal(ctx, () => w.ownerA.client.entities.patchAttrs("x-menu", menu.id, { scope: "public", patch: { items: [1] } }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "attrs.public.items.0" },
      });
    }));

  it("limits the size by the attrs.maxBytes quota", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const session = await w.ownerA.client.auth.session();
      const limit = session.business.plan.quotas["attrs.maxBytes"];
      if (limit === undefined) return ctx.skip("the plan has no attrs.maxBytes quota");
      expect(await refusal(ctx, () => patch(w.ownerA, "owner", { blob: "x".repeat(limit) }))).toMatchObject({
        code: "QUOTA_EXCEEDED",
        details: { quota: "attrs.maxBytes", limit },
      });
      expect((await stored())?.["owner"]).toBeUndefined();
    }));
});
