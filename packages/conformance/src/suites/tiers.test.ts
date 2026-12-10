import type { AccrualResult, CustomerTier, ProgramConfig, RegisterEvent } from "@nextcupfree/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import {
  advance,
  listen,
  loc,
  pointsProgram,
  refusal,
  scanIn,
  settle,
  skipIfNotImplemented,
  staff,
  tiersProgram,
  world,
  type World,
} from "../support.ts";

const day = 86_400;
const withTiers = { planA: { features: ["tiers"] } };

describe("loyalty tiers", () => {
  let w: World;
  let customerId: string;
  const setup = async (program: ProgramConfig = tiersProgram(), opts = withTiers) => {
    w = await world(program, opts);
    customerId = await scanIn(w.a, w.guest);
  };
  beforeEach(() => setup());

  const accrue = (amount = 1, registerId?: string) =>
    w.ownerA.client.commands.accrualCreate({ customerId, programId: w.a.programId, counter: "stamps", amount, ...(registerId ? { registerId } : {}) });
  const tierBonuses = (r: AccrualResult) => (r.bonuses ?? []).filter((o) => o.kind === "tier");
  const staffTier = async (): Promise<CustomerTier | undefined> => {
    const c = (await w.ownerA.client.entities.get("customer", customerId)) as { tiers?: Record<string, CustomerTier> };
    return c.tiers?.[w.a.programId];
  };
  const guestCard = async () => (await w.guest.client.guest.cards()).cards.find((c) => c.business.id === w.a.businessId);

  describe("program block", () => {
    it("needs increasing thresholds and a Cashback counter for receipts", async (ctx) => {
      const patch = (tiers: NonNullable<ProgramConfig["tiers"]>) => w.ownerA.client.entities.update("program", w.a.programId, { tiers });
      const levels = [
        { id: "silver", threshold: 5, bonusPercent: 50 },
        { id: "gold", threshold: 5, bonusPercent: 100 },
      ];
      expect(await refusal(ctx, () => patch({ basis: "visits", periodDays: 30, levels }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "tiers.levels.1.threshold" },
      });
      const dup = [
        { id: "silver", threshold: 5, bonusPercent: 50 },
        { id: "silver", threshold: 6, bonusPercent: 100 },
      ];
      expect(await refusal(ctx, () => patch({ basis: "visits", periodDays: 30, levels: dup }))).toMatchObject({ details: { field: "tiers.levels.1.id" } });
      const falling = [
        { id: "silver", threshold: 5, bonusPercent: 100 },
        { id: "gold", threshold: 6, bonusPercent: 50 },
      ];
      expect(await refusal(ctx, () => patch({ basis: "visits", periodDays: 30, levels: falling }))).toMatchObject({
        details: { field: "tiers.levels.1.bonusPercent" },
      });
      expect(await refusal(ctx, () => patch({ basis: "receipts", periodDays: 30, levels: [{ id: "a", threshold: 100, bonusPercent: 10 }] }))).toMatchObject({
        details: { field: "tiers.basis" },
      });
    });

    it("turns tiers off with null", async (ctx) => {
      const program = await skipIfNotImplemented(ctx, () => w.ownerA.client.entities.update("program", w.a.programId, { tiers: null }));
      expect(program).not.toHaveProperty("tiers");
    });
  });

  describe("bonuses by visits", () => {
    it("starts with no level, reaches silver on the second visit and gives its bonus at once", async (ctx) => {
      const first = await skipIfNotImplemented(ctx, () => accrue(1));
      expect(tierBonuses(first)).toEqual([]);
      expect(await staffTier()).toEqual({ level: null, value: 1, next: { level: "silver", threshold: 2 } });

      const second = await accrue(1);
      const [bonus] = tierBonuses(second);
      expect(bonus).toMatchObject({ kind: "tier", amount: 1, counter: "stamps", customerId, staffId: second.operation.staffId });
      expect(second.balance).toBe(3);
      expect(await staffTier()).toEqual({ level: "silver", value: 2, next: { level: "gold", threshold: 4 } });
    });

    it("keeps Tier bonuses out of the accrual limits", async (ctx) => {
      await setup(tiersProgram({ levels: [{ id: "silver", threshold: 1, bonusPercent: 200 }] }, { maxPerDay: 4 }));
      const r = await skipIfNotImplemented(ctx, () => accrue(3));
      expect(tierBonuses(r)).toMatchObject([{ amount: 6 }]);
      await accrue(1);
      expect(await refusal(ctx, () => accrue(1))).toMatchObject({ code: "LIMIT_EXCEEDED", details: { limit: "maxPerDay" } });
    });

    it("rounds the bonus down and writes nothing for zero", async (ctx) => {
      await setup(tiersProgram({ levels: [{ id: "silver", threshold: 1, bonusPercent: 50 }] }));
      expect(tierBonuses(await skipIfNotImplemented(ctx, () => accrue(1)))).toEqual([]);
      expect(tierBonuses(await accrue(3))).toMatchObject([{ amount: 1 }]);
    });

    it("counts only staff accruals of the rolling period, so the level can drop", async (ctx) => {
      await skipIfNotImplemented(ctx, () => accrue(1));
      await accrue(1);
      expect((await staffTier())?.level).toBe("silver");
      await advance(31 * day);
      w.ownerA = await staff("ownerA-later", w.a.businessId, "owner");
      const r = await accrue(1);
      expect(tierBonuses(r)).toEqual([]);
      expect(await staffTier()).toMatchObject({ level: null, value: 1 });
    });

    it("cuts the bonus to the room under the largest reward without carry-over", async (ctx) => {
      await setup(tiersProgram({ levels: [{ id: "silver", threshold: 1, bonusPercent: 200 }] }, { carryOver: false }));
      const r = await skipIfNotImplemented(ctx, () => accrue(1));
      expect(tierBonuses(r)).toMatchObject([{ amount: 2 }]);
      expect(r.balance).toBe(3);
      const capped = await accrue(2);
      expect(tierBonuses(capped)).toMatchObject([{ amount: 1 }]);
      expect(capped.balance).toBe(6);
    });

    it("sends the Tier bonus to the register stream with the accrual's register", async (ctx) => {
      await setup(tiersProgram({ levels: [{ id: "silver", threshold: 1, bonusPercent: 100 }] }));
      const registerId = loc(w.a, 0).registerId;
      const stream = listen(w.ownerA, registerId);
      await settle();
      try {
        await skipIfNotImplemented(ctx, () => accrue(1, registerId));
        const ev = await stream.waitFor((e: RegisterEvent): e is Extract<RegisterEvent, { type: "accrual.created" }> =>
          e.type === "accrual.created" && e.data.operation.kind === "tier");
        expect(ev.data.operation).toMatchObject({ customerId, registerId, amount: 1 });
      } finally {
        await stream.stop();
      }
    });
  });

  describe("bonuses by receipts", () => {
    const program = (): ProgramConfig => ({
      ...pointsProgram(),
      tiers: { basis: "receipts", periodDays: 90, levels: [{ id: "gold", threshold: 100_000, bonusPercent: 50 }] },
    });
    const receipt = (receiptAmount: number) =>
      w.ownerA.client.commands.accrualCreate({ customerId, programId: w.a.programId, counter: "points", receiptAmount });

    it("sums the receipts of the period and adds the bonus to the points of the receipt", async (ctx) => {
      await setup(program());
      const first = await skipIfNotImplemented(ctx, () => receipt(50_000));
      expect(tierBonuses(first)).toEqual([]);
      const second = await receipt(60_000);
      expect(second.operation.amount).toBe(30);
      expect(tierBonuses(second)).toMatchObject([{ amount: 15, counter: "points" }]);
      expect(await staffTier()).toEqual({ level: "gold", value: 110_000 });
    });
  });

  describe("the plan feature", () => {
    it("without `tiers` gives no bonus and hides tiers from the guest, staff still see them", async (ctx) => {
      await setup(tiersProgram({ levels: [{ id: "silver", threshold: 1, bonusPercent: 100 }] }), { planA: { features: [] } });
      const r = await skipIfNotImplemented(ctx, () => accrue(1));
      expect(tierBonuses(r)).toEqual([]);
      expect(await staffTier()).toMatchObject({ level: "silver", value: 1 });
      const card = await guestCard();
      expect(card?.customer).not.toHaveProperty("tiers");
      expect(card?.programs[0]).not.toHaveProperty("tiers");
    });

    it("with `tiers` shows the guest the program levels and their own tier", async (ctx) => {
      await skipIfNotImplemented(ctx, () => accrue(1));
      const card = await guestCard();
      expect(card?.customer.tiers?.[w.a.programId]).toEqual({ level: null, value: 1, next: { level: "silver", threshold: 2 } });
      expect(card?.programs[0]?.tiers?.levels.map((l) => l.id)).toEqual(["silver", "gold"]);
    });
  });
});
