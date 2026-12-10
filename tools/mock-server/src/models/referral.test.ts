import { describe, expect, it } from "vitest";
import { cutToRoom, settleReferral, validateReferral } from "./referral.ts";

const rewards = [{ id: "free-coffee", counter: "stamps", cost: 6 }];
const referral = { counter: "stamps", referrerBonus: 2, friendBonus: 1, maxPer30Days: 5 };

describe("validateReferral", () => {
  it("accepts a referral block on a known counter", () => {
    expect(() => validateReferral({ counters: { stamps: { welcome: 4 } }, rewards, referral })).not.toThrow();
    expect(() => validateReferral({ counters: { stamps: {} }, rewards })).not.toThrow();
  });

  it("refuses an unknown counter", () => {
    expect(() => validateReferral({ counters: { stamps: {} }, rewards, referral: { ...referral, counter: "nope" } }, "")).toThrow(
      expect.objectContaining({ details: { field: "referral.counter" } }),
    );
  });

  it("keeps welcome plus the friend bonus below the cheapest reward", () => {
    expect(() => validateReferral({ counters: { stamps: { welcome: 5 } }, rewards, referral })).toThrow(
      expect.objectContaining({ details: { field: "referral.friendBonus" } }),
    );
    expect(() => validateReferral({ counters: { stamps: {} }, rewards, referral: { ...referral, friendBonus: 6 } })).toThrow(/friendBonus|cheapest/);
  });
});

describe("settleReferral", () => {
  const base = { programHasReferral: true, planHasReferrals: true, referrerAlive: true, referrerBonuses30Days: 0, maxPer30Days: 5 };

  it("rewards both", () => {
    expect(settleReferral(base)).toEqual({ status: "rewarded", friend: true, referrer: true });
  });

  it("caps the referrer at maxPer30Days and when deleted, the friend still gets theirs", () => {
    expect(settleReferral({ ...base, referrerBonuses30Days: 5 })).toEqual({ status: "capped", friend: true, referrer: false });
    expect(settleReferral({ ...base, referrerAlive: false })).toEqual({ status: "capped", friend: true, referrer: false });
  });

  it("voids without a referral program or the plan feature", () => {
    expect(settleReferral({ ...base, programHasReferral: false })).toEqual({ status: "void", friend: false, referrer: false });
    expect(settleReferral({ ...base, planHasReferrals: false })).toEqual({ status: "void", friend: false, referrer: false });
  });
});

describe("cutToRoom", () => {
  it("keeps a bonus with carry-over or without rewards", () => {
    expect(cutToRoom(5, 10, undefined)).toBe(5);
  });

  it("cuts a bonus to the room under the cap, never below zero", () => {
    expect(cutToRoom(2, 5, 6)).toBe(1);
    expect(cutToRoom(2, 6, 6)).toBe(0);
    expect(cutToRoom(2, 8, 6)).toBe(0);
  });
});
