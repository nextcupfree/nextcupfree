import { describe, expect, it } from "vitest";
import { createClient } from "../index.ts";
import type { AccrualResult, CustomerTier, Feedback, ReferralConfig, TiersConfig } from "../index.ts";
import { fakeFetch, header, json } from "../transport/test-helpers.ts";

const base = "http://s/api/v1";

describe("guest referrals", () => {
  it("returns the stable Referral link of a Customer", async () => {
    const f = fakeFetch([json(200, { url: "https://nextcupfree.com/invite?code=ABCD2345EFGH", code: "ABCD2345EFGH" })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const out = await c.guest.referralLink("cus_1");
    expect(f.calls[0]?.url).toBe(`${base}/guest/customers/cus_1/referral-link`);
    expect(out.code).toBe("ABCD2345EFGH");
  });

  it("accepts a Referral link with a reusable key and surfaces the refusal reason", async () => {
    const f = fakeFetch([
      json(200, { businessId: "biz_1", cards: [] }),
      json(400, { error: { code: "VALIDATION_FAILED", message: "x", details: { field: "code", reason: "own" } } }),
    ]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const out = await c.guest.acceptReferral({ code: "ABCD2345EFGH" }, { idempotencyKey: "ref-key-1" });
    expect(out.businessId).toBe("biz_1");
    expect(header(f.calls[0]!, "Idempotency-Key")).toBe("ref-key-1");
    const err = await c.guest.acceptReferral({ code: "ABCD2345EFGH" }).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "VALIDATION_FAILED", details: { field: "code", reason: "own" } });
  });
});

describe("guest feedback", () => {
  it("sends a rating with optional text and returns the id", async () => {
    const f = fakeFetch([json(201, { id: "fbk_1", createdAt: "2026-12-10T10:00:00Z" })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const out = await c.guest.sendFeedback("cus_1", { rating: 5 }, { idempotencyKey: "fb-key-1" });
    expect(out.id).toBe("fbk_1");
    expect(JSON.parse(String(f.calls[0]?.init.body))).toEqual({ rating: 5 });
    expect(header(f.calls[0]!, "Idempotency-Key")).toBe("fb-key-1");
  });

  it("surfaces the daily limit", async () => {
    const details = { limit: "feedback", retryAfterSeconds: 3600 };
    const f = fakeFetch([json(422, { error: { code: "LIMIT_EXCEEDED", message: "x", details } })]);
    const c = createClient({ baseUrl: base, fetch: f.fetch });
    const err = await c.guest.sendFeedback("cus_1", { rating: 2 }).catch((e: unknown) => e);
    expect(err).toMatchObject({ code: "LIMIT_EXCEEDED", details });
  });
});

describe("engagement types", () => {
  it("exports the program blocks, Customer tiers, bonuses and Feedback", () => {
    const referral: ReferralConfig = { counter: "stamps", referrerBonus: 2, friendBonus: 1, maxPer30Days: 5 };
    const tiers: TiersConfig = { basis: "visits", periodDays: 90, levels: [{ id: "gold", threshold: 10, bonusPercent: 100 }] };
    const tier: CustomerTier = { level: null, value: 3, next: { level: "gold", threshold: 10 } };
    const op = { id: "op_1", customerId: "cus_1", programId: "prg_1", counter: "stamps", kind: "tier" as const, amount: 1, createdAt: "2026-12-10T10:00:00Z" };
    const result: AccrualResult = { operation: { ...op, kind: "accrual" }, balance: 2, bonuses: [op] };
    const feedback: Feedback = { id: "fbk_1", customerId: "cus_1", rating: 4, createdAt: "2026-12-10T10:00:00Z" };
    expect([referral.counter, tiers.levels.length, tier.level, result.bonuses?.length, feedback.rating]).toEqual(["stamps", 1, null, 1, 4]);
  });
});
