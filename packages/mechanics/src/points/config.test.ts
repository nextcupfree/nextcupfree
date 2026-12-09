import { describe, expect, it } from "vitest";
import type { ProgramLike } from "../types.ts";
import {
  basisPointsToPercent,
  defaultPointsConfig,
  fromProgramConfig,
  percentToBasisPoints,
  pointsProtocolField,
  toProgramConfig,
  validatePointsConfig,
  type PointsConfig,
} from "./config.ts";

/** The points example from docs/protocol.md ("Пример программы с баллами") with one reward. */
function example(): ProgramLike {
  return {
    mechanic: "points",
    counters: { points: { carryOver: true, earn: { basisPoints: 500 }, spend: { maxPercent: 30 }, expireAfterDays: 180 } },
    rewards: [{ id: "reward-1", counter: "points", cost: 150, attrs: { public: { title: "Капучино" } } }],
  };
}

describe("percent and basis points", () => {
  it.for([
    [5, 500],
    [2.5, 250],
    [0.01, 1],
    [100, 10000],
  ])("%f %% is %i basis points", ([percent, bp]) => {
    expect(percentToBasisPoints(percent ?? 0)).toBe(bp);
    expect(basisPointsToPercent(bp ?? 0)).toBe(percent);
  });
});

describe("fromProgramConfig / toProgramConfig", () => {
  it("reads the example", () => {
    expect(fromProgramConfig(example())).toEqual({
      earnPercent: 5,
      discount: { enabled: true, maxPercent: 30 },
      rewards: [{ id: "reward-1", title: "Капучино", cost: 150 }],
      welcome: 0,
      expireAfterDays: 180,
    });
  });

  it("round-trips the example", () => {
    expect(toProgramConfig(fromProgramConfig(example()), example())).toEqual(example());
  });

  it("writes a new program with carryOver and without the discount when it is off", () => {
    const config: PointsConfig = { ...defaultPointsConfig, discount: { enabled: false, maxPercent: 30 }, rewards: [{ id: "reward-1", title: " Латте ", cost: 200 }] };
    expect(toProgramConfig(config)).toEqual({
      mechanic: "points",
      counters: { points: { carryOver: true, earn: { basisPoints: 500 } } },
      rewards: [{ id: "reward-1", counter: "points", cost: 200, attrs: { public: { title: "Латте" } } }],
    });
  });

  it("keeps other counters, rewards and attrs of the base", () => {
    const base: ProgramLike = {
      ...example(),
      assetPack: "coffee-classic",
      counters: { ...example().counters, visits: { maxPerDay: 1 } },
      rewards: [
        { id: "visit-gift", counter: "visits", cost: 5 },
        { id: "reward-1", counter: "points", cost: 150, attrs: { public: { title: "Капучино", icon: "cup" }, owner: { note: "x" } } },
      ],
    };
    const config = fromProgramConfig(base);
    config.rewards = [{ ...config.rewards[0]!, cost: 120 }, { id: "", title: "Десерт", cost: 300 }];
    config.expireAfterDays = null;
    const result = toProgramConfig(config, base);
    expect(result.assetPack).toBe("coffee-classic");
    expect(result.counters["visits"]).toEqual({ maxPerDay: 1 });
    expect(result.counters["points"]).toEqual({ carryOver: true, earn: { basisPoints: 500 }, spend: { maxPercent: 30 } });
    expect(result.rewards).toEqual([
      { id: "visit-gift", counter: "visits", cost: 5 },
      { id: "reward-1", counter: "points", cost: 120, attrs: { public: { title: "Капучино", icon: "cup" }, owner: { note: "x" } } },
      { id: "reward-2", counter: "points", cost: 300, attrs: { public: { title: "Десерт" } } },
    ]);
  });
});

describe("validatePointsConfig", () => {
  const valid: PointsConfig = { ...defaultPointsConfig, rewards: [{ id: "reward-1", title: "Капучино", cost: 150 }] };
  const check = (patch: Partial<PointsConfig>) => validatePointsConfig({ ...valid, ...patch });

  it("accepts the default with or without rewards", () => {
    expect(validatePointsConfig(defaultPointsConfig)).toEqual({});
    expect(check({})).toEqual({});
  });

  it.for([
    [{ earnPercent: 0 }, { earnPercent: "error.earnPercent" }],
    [{ earnPercent: 100.5 }, { earnPercent: "error.earnPercent" }],
    [{ earnPercent: 1.234 }, { earnPercent: "error.earnPercent" }],
    [{ discount: { enabled: true, maxPercent: 0 } }, { "discount.maxPercent": "error.maxPercent" }],
    [{ discount: { enabled: false, maxPercent: 0 } }, {}],
    [{ discount: { enabled: false, maxPercent: 30 }, rewards: [] }, { rewards: "error.noWayToSpend" }],
    [{ rewards: [{ id: "reward-1", title: "", cost: 0 }] }, { "rewards.0.title": "error.required", "rewards.0.cost": "error.positiveInteger" }],
    [{ welcome: 150 }, { welcome: "error.welcome" }],
    [{ welcome: -1 }, { welcome: "error.welcome" }],
    [{ maxPerDay: 0 }, { maxPerDay: "error.positiveInteger" }],
    [{ expireAfterDays: 6 }, { expireAfterDays: "error.expireAfterDays" }],
    [{ expireAfterDays: 731 }, { expireAfterDays: "error.expireAfterDays" }],
  ] as const)("refuses %o", ([patch, errors]) => {
    expect(check(patch as Partial<PointsConfig>)).toEqual(errors);
  });

  it("allows welcome points without rewards", () => {
    expect(validatePointsConfig({ ...defaultPointsConfig, welcome: 500 })).toEqual({});
  });

  it("allows at most 20 rewards", () => {
    const rewards = Array.from({ length: 21 }, (_, i) => ({ id: `reward-${i + 1}`, title: "R", cost: 100 + i }));
    expect(check({ rewards })).toEqual({ rewards: "error.tooManyRewards" });
  });
});

describe("pointsProtocolField", () => {
  const program = toProgramConfig({ ...defaultPointsConfig, rewards: [{ id: "reward-1", title: "A", cost: 100 }] }, {
    mechanic: "points",
    counters: {},
    rewards: [{ id: "visit-gift", counter: "visits", cost: 5 }],
  });

  it.for([
    ["counters.points.earn.basisPoints", "earnPercent"],
    ["counters.points.spend.maxPercent", "discount.maxPercent"],
    ["counters.points.welcome", "welcome"],
    ["counters.points.expireAfterDays", "expireAfterDays"],
    ["counters.points.maxPerDay", "maxPerDay"],
    ["rewards.1.cost", "rewards.0.cost"],
    ["rewards.1.attrs.public.title", "rewards.0.title"],
    ["rewards.0.cost", undefined],
    ["counters.visits.maxPerDay", undefined],
  ] as const)("maps %s to %s", ([path, field]) => {
    expect(pointsProtocolField(path, program)).toBe(field);
  });
});
