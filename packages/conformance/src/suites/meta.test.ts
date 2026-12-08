import { PROTOCOL_VERSION } from "@nextcupfree/protocol";
import { describe, expect, it } from "vitest";
import { admin } from "../support.ts";

describe("meta", () => {
  it("reports the protocol version and the supported range", async () => {
    const m = await admin.client.meta();
    expect(m.protocol).toBe(PROTOCOL_VERSION);
    expect(m.supports).toMatch(/\S/);
    if (m.vapidPublicKey !== undefined) expect(m.vapidPublicKey).toMatch(/\S/);
  });

  it("reports the row limit of report queries", async () => {
    const m = await admin.client.meta();
    expect(Number.isInteger(m.limits?.queryMaxRows)).toBe(true);
    expect(m.limits?.queryMaxRows).toBeGreaterThanOrEqual(1);
  });
});
