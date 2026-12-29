import { describe, expect, it } from "vitest";
import { Failure } from "../platform/errors.ts";
import { batchStatusOf, checkBagCodeLimits, codeBatchTtlMs } from "./bag-code.ts";

const hour = 3_600_000;
const now = 1_000 * hour;
const rewards = [{ id: "r", counter: "stamps", cost: 6 }] as never;
const at = (...hoursAgo: number[]) => hoursAgo.map((h) => ({ amount: 1, createdAt: now - h * hour }));

function details(i: Partial<Parameters<typeof checkBagCodeLimits>[0]>): unknown {
  try {
    checkBagCodeLimits({ config: {}, rewards, counter: "stamps", balance: 0, accruals: [], codes: [], now, ...i });
    return undefined;
  } catch (err) {
    return (err as Failure).details;
  }
}

describe("batchStatusOf", () => {
  it("is active until expiresAt and cancelled for good", () => {
    expect(codeBatchTtlMs).toBe(90 * 24 * hour);
    expect(batchStatusOf({ expiresAt: 10 }, 9)).toBe("active");
    expect(batchStatusOf({ expiresAt: 10 }, 10)).toBe("expired");
    expect(batchStatusOf({ expiresAt: 10, cancelledAt: 1 }, 11)).toBe("cancelled");
  });
});

describe("checkBagCodeLimits", () => {
  it("refuses a full card without carry-over", () => {
    expect(details({ balance: 5 })).toBeUndefined();
    expect(details({ balance: 6 })).toEqual({ limit: "carryOver", allowed: 0 });
    expect(details({ balance: 6, config: { carryOver: true } })).toBeUndefined();
  });

  it("counts accruals and codes together against maxPerDay", () => {
    const config = { maxPerDay: 2, maxPerOperation: 1, cooldownMinutes: 60 };
    expect(details({ config, accruals: at(1) })).toBeUndefined();
    expect(details({ config, accruals: at(20), codes: at(1) })).toEqual({ limit: "maxPerDay", allowed: 0, retryAfterSeconds: 4 * 3600 });
  });

  it("allows 5 codes a day without maxPerDay and ignores accruals", () => {
    expect(details({ codes: at(1, 2, 3, 4), accruals: at(1, 1, 1) })).toBeUndefined();
    expect(details({ codes: at(1, 2, 3, 4, 24) })).toBeUndefined();
    expect(details({ codes: at(1, 2, 3, 4, 23) })).toEqual({ limit: "bagCodesPerDay", allowed: 0, retryAfterSeconds: 3600 });
  });
});
