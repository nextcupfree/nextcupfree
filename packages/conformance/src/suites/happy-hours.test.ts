// Happy hours: program block, bonus in the local time of the register's Location, plan feature (docs/protocol.md, «Счастливые часы»).
import type { AccrualResult, ProgramConfig, RegisterEvent } from "@nextcupfree/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import {
  advanceToLocal,
  happyHoursProgram,
  listen,
  loc,
  localWeekday,
  refusal,
  scanIn,
  settle,
  skipIfNotImplemented,
  tiersProgram,
  world,
  type World,
  type WorldOptions,
} from "../support.ts";

const withHappyHours: WorldOptions = { planA: { features: ["happyHours"] } };
const everyDay = [1, 2, 3, 4, 5, 6, 7];

describe("happy hours", () => {
  let w: World;
  let customerId: string;
  const setup = async (program: ProgramConfig = happyHoursProgram(), opts: WorldOptions = withHappyHours) => {
    w = await world(program, opts);
    customerId = await scanIn(w.a, w.guest);
  };
  beforeEach(() => setup());

  const accrue = (amount = 1, registerId?: string) =>
    w.ownerA.client.commands.accrualCreate({ customerId, programId: w.a.programId, counter: "stamps", amount, ...(registerId ? { registerId } : {}) });
  const bonusesOf = (r: AccrualResult, kind: "happyHour" | "tier") => (r.bonuses ?? []).filter((o) => o.kind === kind);
  const guestCard = async () => (await w.guest.client.guest.cards()).cards.find((c) => c.business.id === w.a.businessId);
  const window = (from: string, to: string, bonusPercent = 100, days = everyDay) => ({ days, from, to, bonusPercent });

  describe("program block", () => {
    it("needs a start before the end and unique days", async (ctx) => {
      const patch = (windows: NonNullable<ProgramConfig["happyHours"]>["windows"]) =>
        w.ownerA.client.entities.update("program", w.a.programId, { happyHours: { windows } });
      expect(await refusal(ctx, () => patch([window("10:00", "24:00"), window("17:00", "15:00")]))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "happyHours.windows.1.to" },
      });
      expect(await refusal(ctx, () => patch([window("10:00", "10:00")]))).toMatchObject({ details: { field: "happyHours.windows.0.to" } });
      expect(await refusal(ctx, () => patch([window("10:00", "12:00", 50, [1, 1])]))).toMatchObject({ details: { field: "happyHours.windows.0.days" } });
    });

    it("turns happy hours off with null", async (ctx) => {
      const program = await skipIfNotImplemented(ctx, () => w.ownerA.client.entities.update("program", w.a.programId, { happyHours: null }));
      expect(program).not.toHaveProperty("happyHours");
      const r = await accrue(1);
      expect(bonusesOf(r, "happyHour")).toEqual([]);
    });
  });

  describe("bonus", () => {
    it("adds the window's percent of the accrual with the accrual's Staff member and register", async (ctx) => {
      await setup(happyHoursProgram([window("15:00", "17:00", 100)]));
      await advanceToLocal(15, 30);
      const registerId = loc(w.a, 0).registerId;
      const r = await skipIfNotImplemented(ctx, () => accrue(2, registerId));
      expect(bonusesOf(r, "happyHour")).toMatchObject([
        { kind: "happyHour", amount: 2, counter: "stamps", customerId, staffId: r.operation.staffId, registerId },
      ]);
      expect(r.balance).toBe(4);
    });

    it("includes the start and excludes the end of a window", async (ctx) => {
      await setup(happyHoursProgram([window("15:00", "17:00", 100)]));
      await advanceToLocal(15, 0);
      expect(bonusesOf(await skipIfNotImplemented(ctx, () => accrue(1)), "happyHour")).toHaveLength(1);
      await advanceToLocal(17, 0);
      expect(bonusesOf(await accrue(1), "happyHour")).toEqual([]);
    });

    it("gives the largest percent of overlapping windows, they do not add up", async (ctx) => {
      await setup(happyHoursProgram([window("12:00", "18:00", 50), window("14:00", "16:00", 200)]));
      await advanceToLocal(15, 0);
      expect(bonusesOf(await skipIfNotImplemented(ctx, () => accrue(2)), "happyHour")).toMatchObject([{ amount: 4 }]);
    });

    it("gives nothing on another weekday", async (ctx) => {
      const now = await advanceToLocal(12, 0);
      const today = localWeekday(now);
      await skipIfNotImplemented(ctx, () =>
        w.ownerA.client.entities.update("program", w.a.programId, { happyHours: { windows: [window("00:00", "24:00", 100, [(today % 7) + 1])] } }),
      );
      expect(bonusesOf(await accrue(1), "happyHour")).toEqual([]);
    });

    it("adds up with the Tier bonus, both from the staff accrual", async (ctx) => {
      const tiers = tiersProgram({ levels: [{ id: "silver", threshold: 1, bonusPercent: 100 }] });
      await setup({ ...tiers, happyHours: { windows: [window("00:00", "24:00", 50)] } }, { planA: { features: ["happyHours", "tiers"] } });
      const r = await skipIfNotImplemented(ctx, () => accrue(2));
      expect(bonusesOf(r, "tier")).toMatchObject([{ amount: 2 }]);
      expect(bonusesOf(r, "happyHour")).toMatchObject([{ amount: 1 }]);
      expect(r.bonuses?.map((b) => b.kind)).toEqual(["tier", "happyHour"]);
      expect(r.balance).toBe(5);
    });

    it("rounds down and writes nothing for zero", async (ctx) => {
      await setup(happyHoursProgram([window("00:00", "24:00", 50)]));
      expect(bonusesOf(await skipIfNotImplemented(ctx, () => accrue(1)), "happyHour")).toEqual([]);
      expect(bonusesOf(await accrue(3), "happyHour")).toMatchObject([{ amount: 1 }]);
    });

    it("judges the window in the time zone of the register's Location", async (ctx) => {
      await setup(happyHoursProgram([window("16:00", "18:00", 100)]));
      await skipIfNotImplemented(ctx, () => w.ownerA.client.entities.update("location", loc(w.a, 1).locationId, { timezone: "Asia/Vladivostok" }));
      await advanceToLocal(17, 0, "Asia/Vladivostok"); // 10:00 in Moscow
      expect(bonusesOf(await accrue(1, loc(w.a, 0).registerId), "happyHour")).toEqual([]);
      expect(bonusesOf(await accrue(1, loc(w.a, 1).registerId), "happyHour")).toHaveLength(1);
    });

    it("sends the bonus to the register stream", async (ctx) => {
      const registerId = loc(w.a, 0).registerId;
      const stream = listen(w.ownerA, registerId);
      await settle();
      try {
        await skipIfNotImplemented(ctx, () => accrue(1, registerId));
        const ev = await stream.waitFor((e: RegisterEvent): e is Extract<RegisterEvent, { type: "accrual.created" }> =>
          e.type === "accrual.created" && e.data.operation.kind === "happyHour");
        expect(ev.data.operation).toMatchObject({ customerId, registerId, amount: 1 });
      } finally {
        await stream.stop();
      }
    });
  });

  describe("the plan feature", () => {
    it("without `happyHours` gives no bonus and hides the schedule from the guest, staff still see it", async (ctx) => {
      await setup(happyHoursProgram(), { planA: { features: [] } });
      const r = await skipIfNotImplemented(ctx, () => accrue(1));
      expect(bonusesOf(r, "happyHour")).toEqual([]);
      const program = await w.ownerA.client.entities.get("program", w.a.programId);
      expect(program).toHaveProperty("happyHours.windows");
      expect((await guestCard())?.programs[0]).not.toHaveProperty("happyHours");
    });

    it("with `happyHours` shows the guest the windows and the time zone of their latest scan", async (ctx) => {
      await skipIfNotImplemented(ctx, () => accrue(1));
      expect((await guestCard())?.programs[0]?.happyHours).toMatchObject({ windows: [{ from: "00:00", to: "24:00" }], timeZone: "Europe/Moscow" });
      await w.ownerA.client.entities.update("location", loc(w.a, 1).locationId, { timezone: "Asia/Vladivostok" });
      await scanIn(w.a, w.guest, 1);
      expect((await guestCard())?.programs[0]?.happyHours?.timeZone).toBe("Asia/Vladivostok");
    });
  });
});
