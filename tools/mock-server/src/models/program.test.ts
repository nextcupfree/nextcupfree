import { describe, expect, it } from "vitest";
import { validateProgramConfig } from "./program.ts";

describe("validateProgramConfig", () => {
  const rewards = [{ id: "free-coffee", counter: "stamps", cost: 6 }];

  it("accepts welcome below the cheapest reward", () => {
    expect(() => validateProgramConfig({ counters: { stamps: { welcome: 5 } }, rewards })).not.toThrow();
  });

  it("refuses welcome at or above the cheapest reward", () => {
    expect(() => validateProgramConfig({ counters: { stamps: { welcome: 6 } }, rewards }, "program.")).toThrow(
      expect.objectContaining({ code: "VALIDATION_FAILED", details: { field: "program.counters.stamps.welcome" } }),
    );
  });

  it("refuses rewards of unknown counters and duplicate reward ids", () => {
    expect(() => validateProgramConfig({ counters: { stamps: {} }, rewards: [{ id: "r", counter: "points", cost: 1 }] })).toThrow(/unknown counter/);
    expect(() => validateProgramConfig({ counters: { stamps: {} }, rewards: [...rewards, ...rewards] })).toThrow(/duplicate/);
  });
});
