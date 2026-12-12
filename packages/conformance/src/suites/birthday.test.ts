// Birthday: program block, the guest's date with consent, the yearly change limit, the bonus with a
// staff accrual in the window, the greeting Reminder (docs/protocol.md, «День рождения»).
import type { AccrualResult, GuestBirthday, ProgramConfig } from "@nextcupfree/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import {
  Actor,
  advance,
  advanceToLocal,
  birthdayProgram,
  exampleProgram,
  localDate,
  makePushReady,
  notificationsAfterDispatch,
  refusal,
  scanIn,
  serverNow,
  skipIfNotImplemented,
  staff,
  waitForNotifications,
  world,
  type World,
  type WorldOptions,
} from "../support.ts";

const day = 86_400;
const withBirthday: WorldOptions = { planA: { features: ["birthday"] } };
const consent = { textVersion: "conformance-birthday-1" };

describe("birthday", () => {
  let w: World;
  let customerId: string;
  const setup = async (program: ProgramConfig = birthdayProgram(), opts: WorldOptions = withBirthday) => {
    w = await world(program, opts);
    await advanceToLocal(12, 0);
    customerId = await scanIn(w.a, w.guest);
  };
  beforeEach(() => setup());

  /** Sets the guest's birthday `inDays` days after the server's current local date. */
  const setIn = async (inDays: number, guest = w.guest, cid = customerId): Promise<GuestBirthday> =>
    guest.client.guest.setBirthday(cid, { ...localDate(await serverNow(), inDays), consent });
  /** Moves the clock and signs the Owner in again (staff sessions may end after 30 days). */
  const later = async (seconds: number) => {
    await advance(seconds);
    w.ownerA = await staff(`ownerA-${seconds}`, w.a.businessId, "owner");
  };
  const accrue = (amount = 1, counter = "stamps") => w.ownerA.client.commands.accrualCreate({ customerId, programId: w.a.programId, counter, amount });
  const birthdayBonuses = (r: AccrualResult) => (r.bonuses ?? []).filter((o) => o.kind === "birthday");
  const staffCustomer = async () => (await w.ownerA.client.entities.get("customer", customerId)) as Record<string, unknown> & { birthdayBonus?: Record<string, string> };
  const guestCard = async (guest = w.guest) => (await guest.client.guest.cards()).cards.find((c) => c.business.id === w.a.businessId);

  describe("program block", () => {
    it("takes at most one of a fixed amount on a counter, a percent and a discount", async (ctx) => {
      const patch = (birthday: NonNullable<ProgramConfig["birthday"]>) => w.ownerA.client.entities.update("program", w.a.programId, { birthday });
      expect(await refusal(ctx, () => patch({ windowDays: 3, counter: "stamps", amount: 2, percent: 50 }))).toMatchObject({
        code: "VALIDATION_FAILED",
        details: { field: "birthday.amount" },
      });
      expect(await refusal(ctx, () => patch({ windowDays: 3 }))).toMatchObject({ details: { field: "birthday.amount" } });
      expect(await refusal(ctx, () => patch({ windowDays: 3, counter: "coins", amount: 2 }))).toMatchObject({ details: { field: "birthday.counter" } });
      expect(await refusal(ctx, () => patch({ windowDays: 3, amount: 2 }))).toMatchObject({ details: { field: "birthday.counter" } });
      expect(await refusal(ctx, () => patch({ windowDays: 3, counter: "stamps", percent: 50 }))).toMatchObject({ details: { field: "birthday.counter" } });
      expect(await refusal(ctx, () => patch({ windowDays: 3, percent: 50, discountPercent: 10 }))).toMatchObject({ details: { field: "birthday.amount" } });
      expect(await refusal(ctx, () => patch({ windowDays: 3, counter: "stamps", discountPercent: 10 }))).toMatchObject({ details: { field: "birthday.counter" } });
      expect(await refusal(ctx, () => patch({ windowDays: 3, discountPercent: 101 }))).toMatchObject({ details: { field: "birthday.discountPercent" } });
      expect(await refusal(ctx, () => patch({ windowDays: 3, discountPercent: 10, text: "  " }))).toMatchObject({ details: { field: "birthday.text" } });
      expect(await refusal(ctx, () => patch({ windowDays: 3, text: "я".repeat(141) }))).toMatchObject({ details: { field: "birthday.text" } });
    });

    it("shows the discount and the trimmed text to the guest and Staff, replacing the old gift", async (ctx) => {
      const birthday = { windowDays: 0, discountPercent: 10, text: "На всё меню" };
      await skipIfNotImplemented(ctx, () => w.ownerA.client.entities.update("program", w.a.programId, { birthday: { ...birthday, text: " На всё меню ", greeting: false } }));
      expect((await guestCard())?.programs[0]?.birthday).toEqual(birthday);
      expect(await w.cashierA.client.entities.get("program", w.a.programId)).toMatchObject({ birthday });
    });

    it("turns the birthday bonus off with null and hides `greeting` from guests", async (ctx) => {
      const card = await skipIfNotImplemented(ctx, () => guestCard());
      expect(card?.programs[0]?.birthday).toEqual({ windowDays: 3, counter: "stamps", amount: 2 });
      const program = await w.ownerA.client.entities.update("program", w.a.programId, { birthday: null });
      expect(program).not.toHaveProperty("birthday");
    });
  });

  describe("the guest's date", () => {
    it("is stored with consent and shown only to the guest", async (ctx) => {
      const before = await serverNow();
      const stored = await skipIfNotImplemented(ctx, () => setIn(40));
      expect(stored).toMatchObject(localDate(before, 40));
      expect(Date.parse(stored.changeableAt) - Date.parse(stored.setAt)).toBe(365 * day * 1000);
      expect((await guestCard())?.birthday).toEqual(stored);
      const seen = await staffCustomer();
      expect(seen).not.toHaveProperty("birthday");
      expect(JSON.stringify(seen)).not.toContain(stored.setAt);
    });

    it("refuses another guest's Customer, a plan without the feature and a business without a birthday program", async (ctx) => {
      const stranger = new Actor("stranger");
      await scanIn(w.b, stranger);
      expect(await refusal(ctx, () => stranger.client.guest.setBirthday(customerId, { month: 3, day: 1, consent }))).toMatchObject({ code: "NOT_FOUND" });

      await setup(birthdayProgram(), { planA: { features: [] } });
      expect(await refusal(ctx, () => setIn(10))).toMatchObject({ code: "FEATURE_NOT_IN_PLAN", details: { feature: "birthday" } });

      await setup(exampleProgram());
      expect(await refusal(ctx, () => setIn(10))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "customerId", reason: "noBirthdayProgram" } });
    });

    it("refuses impossible dates and a missing consent, allows 29 February", async (ctx) => {
      const set = (month: number, d: number, textVersion = consent.textVersion) => w.guest.client.guest.setBirthday(customerId, { month, day: d, consent: { textVersion } });
      expect(await refusal(ctx, () => set(4, 31))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "day" } });
      expect(await refusal(ctx, () => set(13, 1))).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "month" } });
      const noConsent = await refusal(ctx, () => set(5, 1, ""));
      expect(noConsent.code).toBe("VALIDATION_FAILED");
      expect(String(noConsent.details["field"])).toMatch(/^consent/);
      expect(await set(2, 29)).toMatchObject({ month: 2, day: 29 });
    });

    it("keeps the same date as it is and refuses another one for 365 days", async (ctx) => {
      const first = await skipIfNotImplemented(ctx, () => setIn(40));
      await advance(day);
      expect(await w.guest.client.guest.setBirthday(customerId, { month: first.month, day: first.day, consent })).toEqual(first);
      const other = { ...localDate(await serverNow(), 60), consent };
      const err = await refusal(ctx, () => w.guest.client.guest.setBirthday(customerId, other));
      expect(err).toMatchObject({ code: "LIMIT_EXCEEDED", details: { limit: "birthday" } });
      expect(Number(err.details["retryAfterSeconds"])).toBeGreaterThan(363 * day);
      await advance(365 * day);
      expect(await w.guest.client.guest.setBirthday(customerId, other)).toMatchObject({ month: other.month, day: other.day });
    });

    it("is deleted by the guest, but the yearly limit keeps counting", async (ctx) => {
      await skipIfNotImplemented(ctx, () => setIn(40));
      await w.guest.client.guest.deleteBirthday(customerId);
      await w.guest.client.guest.deleteBirthday(customerId);
      expect(await guestCard()).not.toHaveProperty("birthday");
      expect(await refusal(ctx, () => setIn(50))).toMatchObject({ code: "LIMIT_EXCEEDED", details: { limit: "birthday" } });
    });

    it("survives a merge of cards on recovery", async (ctx) => {
      const phone = new Actor("phone");
      const phoneCustomer = await scanIn(w.a, phone);
      const stored = await skipIfNotImplemented(ctx, () => setIn(40, phone, phoneCustomer));
      const link = await w.guest.client.guest.createInstallLink();
      await phone.client.guest.claimInstall({ token: link.manifestUrl.split("/").pop() ?? "" });
      expect((await guestCard(phone))?.birthday).toMatchObject({ month: stored.month, day: stored.day });
    });
  });

  describe("bonus", () => {
    it("gives the fixed bonus with the first staff accrual in the window, once", async (ctx) => {
      await skipIfNotImplemented(ctx, () => setIn(40));
      await later(40 * day);
      expect((await staffCustomer()).birthdayBonus).toEqual({ [w.a.programId]: "available" });
      const first = await accrue(1);
      expect(birthdayBonuses(first)).toMatchObject([{ kind: "birthday", amount: 2, counter: "stamps", customerId, staffId: first.operation.staffId }]);
      expect(first.balance).toBe(3);
      expect((await staffCustomer()).birthdayBonus).toEqual({ [w.a.programId]: "given" });
      expect((await guestCard())?.customer.birthdayBonus).toEqual({ [w.a.programId]: "given" });
      expect(birthdayBonuses(await accrue(1))).toEqual([]);
    });

    it("gives a percent of the accrual on its counter", async (ctx) => {
      await setup(birthdayProgram({ percent: 100 }));
      await skipIfNotImplemented(ctx, () => setIn(40));
      await later(38 * day);
      expect(birthdayBonuses(await accrue(2))).toMatchObject([{ amount: 2, counter: "stamps" }]);
    });

    it("waits for the next year when the date was set less than 30 days before the window", async (ctx) => {
      await skipIfNotImplemented(ctx, () => setIn(10));
      await later(10 * day);
      expect((await guestCard())?.customer.birthdayBonus).toEqual({ [w.a.programId]: "early" });
      expect((await staffCustomer()).birthdayBonus ?? {}).toEqual({});
      expect(birthdayBonuses(await accrue(1))).toEqual([]);
    });

    it("writes nothing for a discount or a text, which stay available in the window", async (ctx) => {
      for (const gift of [{ discountPercent: 10 }, { text: "Десерт в подарок" }]) {
        await setup(birthdayProgram(gift));
        await skipIfNotImplemented(ctx, () => setIn(40));
        await later(40 * day);
        for (const balance of [1, 2]) {
          const r = await accrue(1);
          expect(birthdayBonuses(r)).toEqual([]);
          expect(r.balance).toBe(balance);
          expect((await staffCustomer()).birthdayBonus).toEqual({ [w.a.programId]: "available" });
        }
        expect((await guestCard())?.customer.birthdayBonus).toEqual({ [w.a.programId]: "available" });
      }
    });

    it("keeps the 30 days rule for a discount and never shows the date to Staff", async (ctx) => {
      await setup(birthdayProgram({ discountPercent: 10 }));
      await skipIfNotImplemented(ctx, () => setIn(10));
      await later(10 * day);
      expect((await guestCard())?.customer.birthdayBonus).toEqual({ [w.a.programId]: "early" });
      const seen = await staffCustomer();
      expect(seen.birthdayBonus ?? {}).toEqual({});
      expect(seen).not.toHaveProperty("birthday");
    });

    it("is available again when a given gift becomes a discount", async (ctx) => {
      await skipIfNotImplemented(ctx, () => setIn(40));
      await later(40 * day);
      await accrue(1);
      expect((await staffCustomer()).birthdayBonus).toEqual({ [w.a.programId]: "given" });
      await w.ownerA.client.entities.update("program", w.a.programId, { birthday: { windowDays: 3, discountPercent: 10 } });
      expect((await staffCustomer()).birthdayBonus).toEqual({ [w.a.programId]: "available" });
    });

    it("gives nothing outside the window", async (ctx) => {
      await skipIfNotImplemented(ctx, () => setIn(40));
      await later(30 * day);
      expect((await staffCustomer()).birthdayBonus ?? {}).toEqual({});
      expect(birthdayBonuses(await accrue(1))).toEqual([]);
    });
  });

  describe("greeting", () => {
    const greetingSetup = async (program: ProgramConfig = birthdayProgram()) => {
      await setup(program, { planA: { features: ["birthday", "broadcasts"] } });
      await makePushReady(w.guest, w.a.businessId);
    };

    it("is sent at the start of the window to a Push-ready guest", async (ctx) => {
      await greetingSetup();
      await skipIfNotImplemented(ctx, () => setIn(40));
      await later(37 * day);
      const [greeting] = await waitForNotifications(customerId, 1, "reminder.birthday", 8000);
      expect(greeting?.payload).toMatchObject({ kind: "reminder.birthday", businessId: w.a.businessId });
    });

    it("carries the Owner's text", async (ctx) => {
      await greetingSetup(birthdayProgram({ discountPercent: 15, text: "На всё меню" }));
      await skipIfNotImplemented(ctx, () => setIn(40));
      await later(37 * day);
      const [greeting] = await waitForNotifications(customerId, 1, "reminder.birthday", 8000);
      expect(greeting?.payload.body).toContain("15 %");
      expect(greeting?.payload.body).toMatch(/На всё меню$/);
    });

    it("is not sent with `greeting: false`, without consent or for an early date", async (ctx) => {
      await greetingSetup(birthdayProgram({ counter: "stamps", amount: 2, greeting: false }));
      await skipIfNotImplemented(ctx, () => setIn(40));
      await later(37 * day);
      expect(await notificationsAfterDispatch(customerId, "reminder.birthday")).toEqual([]);

      await setup(birthdayProgram(), { planA: { features: ["birthday", "broadcasts"] } });
      await setIn(40);
      await later(37 * day);
      expect(await notificationsAfterDispatch(customerId, "reminder.birthday")).toEqual([]);

      await greetingSetup();
      await setIn(10);
      await later(7 * day);
      expect(await notificationsAfterDispatch(customerId, "reminder.birthday")).toEqual([]);
    });
  });
});
