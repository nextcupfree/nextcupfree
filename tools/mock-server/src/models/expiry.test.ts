import { describe, expect, it } from "vitest";
import { expiresAt } from "./expiry.ts";

const day = 86400_000;

describe("expiresAt", () => {
  it("is the last change plus expireAfterDays while the balance is above 0", () => {
    expect(expiresAt({ expireAfterDays: 30 }, 25, 1000)).toBe(1000 + 30 * day);
  });

  it("is undefined without expiry, without a balance or without a change", () => {
    expect(expiresAt({}, 25, 1000)).toBeUndefined();
    expect(expiresAt({ expireAfterDays: 30 }, 0, 1000)).toBeUndefined();
    expect(expiresAt({ expireAfterDays: 30 }, 25, undefined)).toBeUndefined();
  });
});
