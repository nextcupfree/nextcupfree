import { beforeEach, describe, expect, it } from "vitest";
import { exampleProgram, loc, refusal, skipIfNotImplemented, world, type World } from "../support.ts";

// Business B has 1 location, 1 register and 1 active program on the free plan.
describe("free-plan quotas", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  const limitOf = async (ctx: { skip: (note?: string) => never }, name: string): Promise<number> => {
    const limit = (await w.ownerB.client.auth.session()).business.plan.quotas[name];
    if (limit === undefined) return ctx.skip(`the plan has no ${name} quota`);
    return limit;
  };

  it("exposes the free plan with its quotas", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      expect((await w.ownerB.client.auth.session()).business.plan).toMatchObject({
        quotas: { "locations.max": 1, "registers.max": 2, "programs.max": 1, "partners.max": 2 },
      });
    }));

  it("limits locations", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const limit = await limitOf(ctx, "locations.max");
      expect(await refusal(ctx, () => w.ownerB.client.entities.create("location", { name: "Вторая" }))).toMatchObject({
        code: "QUOTA_EXCEEDED",
        status: 422,
        details: { quota: "locations.max", limit },
      });
    }));

  it("limits registers", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const limit = await limitOf(ctx, "registers.max");
      const locationId = loc(w.b, 0).locationId;
      for (let i = 1; i < limit; i++) await w.ownerB.client.entities.create("register", { locationId, name: `Касса ${i + 1}` });
      expect(await refusal(ctx, () => w.ownerB.client.entities.create("register", { locationId, name: "Лишняя" }))).toMatchObject({
        code: "QUOTA_EXCEEDED",
        details: { quota: "registers.max", limit },
      });
    }));

  it("limits active programs", (ctx) =>
    skipIfNotImplemented(ctx, async () => {
      const limit = await limitOf(ctx, "programs.max");
      expect(await refusal(ctx, () => w.ownerB.client.entities.create("program", exampleProgram()))).toMatchObject({
        code: "QUOTA_EXCEEDED",
        details: { quota: "programs.max", limit },
      });
    }));
});
