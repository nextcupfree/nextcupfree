import { beforeEach, describe, expect, it } from "vitest";
import { ProtocolError } from "@nextcupfree/sdk";
import { loc, world, type World } from "../support.ts";

describe("rate limits", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
  });

  it("answers 429 RATE_LIMITED with retryAfterSeconds when a device scans too often", async () => {
    let limited: ProtocolError | undefined;
    for (let i = 0; i < 40 && !limited; i++) {
      try {
        await w.guest.client.guest.scan({ registerCode: loc(w.a, 0).registerCode });
      } catch (err) {
        if (!(err instanceof ProtocolError)) throw err;
        limited = err;
      }
    }
    expect(limited).toMatchObject({ code: "RATE_LIMITED", status: 429 });
    expect(limited?.details["retryAfterSeconds"]).toBeGreaterThan(0);
  });
});
