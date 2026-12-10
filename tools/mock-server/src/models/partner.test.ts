import { describe, expect, it } from "vitest";
import type { PartnershipRec } from "../store/store.ts";
import {
  acceptRefusal,
  countJoin,
  guestBonus,
  inviteExpiresAt,
  inviteOpen,
  joinOutcome,
  mergePartnerState,
  pendingBonus,
  settleAccrual,
  sidesOf,
  validateOffer,
  type ProgramInfo,
} from "./partner.ts";

const day = 86_400_000;

const detailsOf = (fn: () => unknown) => {
  try {
    fn();
  } catch (err) {
    return { code: (err as { code: string }).code, ...(err as { details: Record<string, unknown> }).details };
  }
  throw new Error("expected a refusal");
};

const programs = (programId: string): ProgramInfo | undefined =>
  programId === "prg_b"
    ? { counters: { stamps: { welcome: 1, maxPerOperation: 3 }, visits: { maxPerOperation: 1 } }, rewards: [{ id: "free", counter: "stamps", cost: 6 }] }
    : undefined;

const partnership = (): PartnershipRec => ({
  id: "prt_1",
  sides: [
    { businessId: "biz_a", joined: 0, firstPurchases: 0 },
    { businessId: "biz_b", joined: 0, firstPurchases: 0 },
  ],
  createdAt: 0,
});

describe("validateOffer", () => {
  it("trims the text and the address and keeps a valid bonus", () => {
    const bonus = { programId: "prg_b", counter: "stamps", amount: 4 };
    expect(validateOffer({ text: "  Пекарня  ", address: " ул. Ленина, 5 ", bonus }, programs)).toEqual({ text: "Пекарня", address: "ул. Ленина, 5", bonus });
    expect(validateOffer({ text: "Пекарня", bonus: null }, programs)).toEqual({ text: "Пекарня" });
  });

  it("allows any amount on a counter without rewards", () => {
    expect(validateOffer({ text: "Пекарня", bonus: { programId: "prg_b", counter: "visits", amount: 1000 } }, programs).bonus?.amount).toBe(1000);
  });

  it.each([
    ["an empty text after trimming", { text: "   " }, { field: "myOffer.text" }],
    ["a control character in the text", { text: "Пекарня\u0007" }, { field: "myOffer.text" }],
    ["a line break in the text", { text: "Пекарня\nрядом" }, { field: "myOffer.text" }],
    ["an empty address after trimming", { text: "Пекарня", address: "  " }, { field: "myOffer.address" }],
    ["a control character in the address", { text: "Пекарня", address: "ул.\tЛенина" }, { field: "myOffer.address" }],
    ["a program that is not an active program of the business", { text: "Пекарня", bonus: { programId: "prg_a", counter: "stamps", amount: 1 } }, { field: "myOffer.bonus.programId" }],
    ["an unknown counter", { text: "Пекарня", bonus: { programId: "prg_b", counter: "coffee", amount: 1 } }, { field: "myOffer.bonus.counter" }],
    ["welcome plus bonus at the cheapest reward", { text: "Пекарня", bonus: { programId: "prg_b", counter: "stamps", amount: 5 } }, { field: "myOffer.bonus.amount", reason: "tooLarge" }],
  ])("refuses %s", (_name, offer, details) => {
    expect(detailsOf(() => validateOffer(offer, programs))).toMatchObject({ code: "VALIDATION_FAILED", ...details });
  });
});

describe("Partner invite", () => {
  it("lasts 7 days", () => {
    const at = inviteExpiresAt(1000);
    expect(at).toBe(1000 + 7 * day);
    expect(inviteOpen({ expiresAt: at }, at - 1)).toBe(true);
    expect(inviteOpen({ expiresAt: at }, at)).toBe(false);
    expect(inviteOpen(undefined, 0)).toBe(false);
  });
});

describe("acceptRefusal", () => {
  const ok = { inviteOpen: true, own: false, exists: false, mine: { count: 0, limit: 2 }, theirs: { count: 0, limit: 2 } };

  it("accepts below both quotas and without quotas", () => {
    expect(acceptRefusal(ok)).toBeUndefined();
    expect(acceptRefusal({ ...ok, mine: { count: 50 }, theirs: { count: 50 } })).toBeUndefined();
  });

  it("refuses in the order of the protocol", () => {
    const all = { inviteOpen: false, own: true, exists: true, mine: { count: 2, limit: 2 }, theirs: { count: 2, limit: 2 } };
    expect(detailsOf(() => acceptRefusal(all))).toEqual({ code: "VALIDATION_FAILED", field: "token", reason: "unknown" });
    expect(detailsOf(() => acceptRefusal({ ...all, inviteOpen: true }))).toEqual({ code: "VALIDATION_FAILED", field: "token", reason: "own" });
    expect(detailsOf(() => acceptRefusal({ ...all, inviteOpen: true, own: false }))).toEqual({ code: "VALIDATION_FAILED", field: "token", reason: "exists" });
    expect(detailsOf(() => acceptRefusal({ ...all, inviteOpen: true, own: false, exists: false }))).toEqual({ code: "QUOTA_EXCEEDED", quota: "partners.max", limit: 2 });
    expect(detailsOf(() => acceptRefusal({ ...ok, theirs: { count: 10, limit: 10 } }))).toEqual({ code: "QUOTA_EXCEEDED", quota: "partners.max", side: "partner" });
  });
});

describe("sidesOf and counters", () => {
  it("sees the Partnership from either side", () => {
    const p = partnership();
    expect(sidesOf(p, "biz_a")?.theirs.businessId).toBe("biz_b");
    expect(sidesOf(p, "biz_b")?.mine.businessId).toBe("biz_b");
    expect(sidesOf(p, "biz_c")).toBeUndefined();
  });

  it("counts a join on the partner's side: its joined is the other side's sent", () => {
    const p = partnership();
    countJoin(p, "biz_b");
    expect(sidesOf(p, "biz_b")?.mine.joined).toBe(1);
    expect(sidesOf(p, "biz_a")?.theirs.joined).toBe(1);
    expect(sidesOf(p, "biz_a")?.mine.joined).toBe(0);
  });
});

describe("joinOutcome", () => {
  const ok = { customerOwned: true, side: true, partnerHasOffer: true, hasCardAtPartner: false };

  it("creates a Customer, or answers the same for an existing card", () => {
    expect(joinOutcome(ok)).toBe("created");
    expect(joinOutcome({ ...ok, hasCardAtPartner: true })).toBe("existing");
  });

  it("refuses a foreign Customer first, then an unknown Partnership or offer", () => {
    expect(joinOutcome({ customerOwned: false, side: false, partnerHasOffer: false, hasCardAtPartner: true })).toBe("notFound");
    expect(joinOutcome({ ...ok, side: false })).toBe("unknown");
    expect(joinOutcome({ ...ok, partnerHasOffer: false, hasCardAtPartner: true })).toBe("unknown");
  });
});

describe("pending bonus", () => {
  const bonus = { programId: "prg_b", counter: "stamps", amount: 2 };

  it("is a copy of the offer's bonus while its program is active", () => {
    const offer = { text: "Пекарня", bonus };
    const pending = pendingBonus(offer, programs);
    expect(pending).toEqual(bonus);
    expect(pending).not.toBe(bonus);
    expect(pendingBonus({ text: "Пекарня" }, programs)).toBeUndefined();
    expect(pendingBonus({ text: "Пекарня", bonus: { ...bonus, programId: "prg_gone" } }, programs)).toBeUndefined();
    expect(pendingBonus({ text: "Пекарня", bonus: { ...bonus, counter: "gone" } }, programs)).toBeUndefined();
  });

  it("is shown to guests without the program id", () => {
    expect(guestBonus({ text: "Пекарня", bonus }, programs)).toEqual({ amount: 2, counter: "stamps" });
    expect(guestBonus({ text: "Пекарня", bonus: { ...bonus, programId: "prg_gone" } }, programs)).toBeUndefined();
  });
});

describe("settleAccrual", () => {
  const bonus = { programId: "prg_b", counter: "stamps", amount: 2 };

  it("counts the first purchase once, in any program, while the Partnership exists", () => {
    const first = settleAccrual({ partnerId: "prt_1" }, "prg_other", true);
    expect(first).toEqual({ firstPurchase: "prt_1", state: {} });
    expect(settleAccrual(first.state, "prg_other", true)).toEqual({ state: {} });
    expect(settleAccrual({ partnerId: "prt_1" }, "prg_b", false)).toEqual({ state: {} });
  });

  it("gives the bonus once with the first accrual in its program", () => {
    const other = settleAccrual({ partnerId: "prt_1", partnerBonus: bonus }, "prg_other", true);
    expect(other).toEqual({ firstPurchase: "prt_1", state: { partnerBonus: bonus } });
    const given = settleAccrual(other.state, "prg_b", true);
    expect(given).toEqual({ bonus, state: {} });
    expect(settleAccrual(given.state, "prg_b", true)).toEqual({ state: {} });
  });

  it("gives a pending bonus after the Partnership ended", () => {
    expect(settleAccrual({ partnerId: "prt_gone", partnerBonus: bonus }, "prg_b", false)).toEqual({ bonus, state: {} });
  });
});

describe("mergePartnerState", () => {
  const bonus = { programId: "prg_b", counter: "stamps", amount: 2 };

  it("ends the pending bonus of a new card merged into an older one", () => {
    const older = { createdAt: 1 };
    const joined = { createdAt: 2, partnerId: "prt_1", partnerBonus: bonus };
    expect(mergePartnerState(older, joined)).toEqual({});
    expect(mergePartnerState(joined, older)).toEqual({});
  });

  it("keeps the state of the older card", () => {
    const olderJoined = { createdAt: 1, partnerId: "prt_1", partnerBonus: bonus };
    const newer = { createdAt: 2, partnerId: "prt_2" };
    expect(mergePartnerState(newer, olderJoined)).toEqual({ partnerId: "prt_1", partnerBonus: bonus });
    expect(mergePartnerState(olderJoined, newer)).toEqual({ partnerId: "prt_1", partnerBonus: bonus });
  });
});
