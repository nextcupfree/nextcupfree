import { describe, expect, it } from "vitest";
import { protocolExampleProgram } from "../test-utils.tsx";
import type { ProgramLike } from "../types.ts";
import { defaultStampsConfig, fromProgramConfig, stampsProtocolField, toProgramConfig, validateStampsConfig, type StampsConfig } from "./config.ts";

const example = protocolExampleProgram();

describe("fromProgramConfig", () => {
  it("reads the docs/protocol.md example", () => {
    expect(fromProgramConfig(example)).toEqual({
      assetPack: "coffee-classic",
      reward: { id: "free-coffee", title: "Бесплатный кофе", cost: 6 },
      welcome: 1,
      carryOver: false,
      maxPerOperation: 3,
      maxPerDay: 5,
      cooldownMinutes: 0,
      expireAfterDays: null,
    });
  });

  it("fills defaults for a bare program", () => {
    const config = fromProgramConfig({ mechanic: "stamps", counters: { stamps: {} }, rewards: [] });
    expect(config).toEqual({
      assetPack: "coffee-classic",
      reward: defaultStampsConfig.reward,
      welcome: 0,
      carryOver: false,
      cooldownMinutes: 0,
      expireAfterDays: null,
    });
    expect("maxPerDay" in config).toBe(false);
  });
});

describe("toProgramConfig", () => {
  it("round-trips the docs/protocol.md example exactly", () => {
    expect(toProgramConfig(fromProgramConfig(example), example)).toEqual(example);
  });

  it("keeps other counters, other rewards, unknown keys and attrs", () => {
    const base = {
      ...example,
      id: "prg_1",
      active: true,
      counters: { ...example.counters, visits: { maxPerDay: 1 } },
      rewards: [
        { id: "free-coffee", counter: "stamps", cost: 6, attrs: { public: { title: "Кофе", icon: "cup" }, owner: { note: "x" } } },
        { id: "free-cake", counter: "stamps", cost: 10 },
      ],
    } as ProgramLike;
    const edited: StampsConfig = { ...fromProgramConfig(base), reward: { id: "free-coffee", title: " Латте ", cost: 5 } };
    const result = toProgramConfig(edited, base) as ProgramLike & { id: string; active: boolean };
    expect(result.id).toBe("prg_1");
    expect(result.active).toBe(true);
    expect(result.counters["visits"]).toEqual({ maxPerDay: 1 });
    expect(result.rewards).toEqual([
      { id: "free-coffee", counter: "stamps", cost: 5, attrs: { public: { title: "Латте", icon: "cup" }, owner: { note: "x" } } },
      { id: "free-cake", counter: "stamps", cost: 10 },
    ]);
  });

  it("removes a limit cleared in the editor", () => {
    const { maxPerDay: _removed, ...config } = fromProgramConfig(example);
    const counter = toProgramConfig(config, example).counters["stamps"];
    expect(counter).toEqual({ maxPerOperation: 3, cooldownMinutes: 0, welcome: 1, carryOver: false });
  });

  it("creates a new program config without a base", () => {
    const result = toProgramConfig({ ...defaultStampsConfig, reward: { ...defaultStampsConfig.reward, title: "Пицца" } });
    expect(result).toEqual({
      mechanic: "stamps",
      assetPack: "coffee-classic",
      counters: { stamps: { welcome: 1, carryOver: false, cooldownMinutes: 0, maxPerOperation: 3, maxPerDay: 5 } },
      rewards: [{ id: "reward-1", counter: "stamps", cost: 6, attrs: { public: { title: "Пицца" } } }],
    });
  });
});

describe("expiry", () => {
  it("reads, writes and removes expireAfterDays", () => {
    const base: ProgramLike = { ...example, counters: { stamps: { ...example.counters["stamps"], expireAfterDays: 90 } } };
    const config = fromProgramConfig(base);
    expect(config.expireAfterDays).toBe(90);
    expect(toProgramConfig(config, base)).toEqual(base);
    expect(toProgramConfig({ ...config, expireAfterDays: null }, base).counters["stamps"]).toEqual(example.counters["stamps"]);
  });
});

describe("validateStampsConfig", () => {
  const valid: StampsConfig = fromProgramConfig(example);
  const check = (patch: Partial<StampsConfig>) => validateStampsConfig({ ...valid, ...patch });

  it("accepts the example", () => {
    expect(validateStampsConfig(valid)).toEqual({});
  });

  it.each([
    [{ welcome: 6 }, { welcome: "error.welcome" }],
    [{ welcome: 5 }, {}],
    [{ welcome: -1 }, { welcome: "error.welcome" }],
    [{ welcome: 0.5 }, { welcome: "error.welcome" }],
    [{ reward: { id: "r", title: "Кофе", cost: 0 } }, { "reward.cost": "error.positiveInteger", welcome: "error.welcome" }],
    [{ reward: { id: "r", title: "Кофе", cost: 1.5 } }, { "reward.cost": "error.positiveInteger" }],
    [{ reward: { id: "r", title: "   ", cost: 6 } }, { "reward.title": "error.required" }],
    [{ assetPack: "nope" }, { assetPack: "error.assetPack" }],
    [{ maxPerOperation: 0 }, { maxPerOperation: "error.positiveInteger" }],
    [{ maxPerDay: 2.5 }, { maxPerDay: "error.positiveInteger" }],
    [{ cooldownMinutes: -60 }, { cooldownMinutes: "error.nonNegative" }],
    [{ cooldownMinutes: 90 }, {}],
    [{ expireAfterDays: 6 }, { expireAfterDays: "error.expireAfterDays" }],
    [{ expireAfterDays: 730 }, {}],
  ] as const)("%j → %j", (patch, errors) => {
    expect(check(patch as Partial<StampsConfig>)).toEqual(errors);
  });
});

describe("reward id", () => {
  it("does not reuse an id taken by a reward of another counter", () => {
    const program: ProgramLike = {
      mechanic: "stamps",
      counters: { stamps: {}, visits: {} },
      rewards: [
        { id: "reward-1", counter: "visits", cost: 3 },
        { id: "reward-2", counter: "visits", cost: 5 },
      ],
    };
    const config = fromProgramConfig(program);
    expect(config.reward.id).toBe("reward-3");
    const ids = toProgramConfig({ ...config, reward: { ...config.reward, title: "Кофе" } }, program).rewards.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("stampsProtocolField", () => {
  const program: ProgramLike = {
    mechanic: "stamps",
    counters: { visits: {}, stamps: { welcome: 1 } },
    rewards: [
      { id: "visit-gift", counter: "visits", cost: 10 },
      { id: "free-coffee", counter: "stamps", cost: 6 },
    ],
  };

  it("maps the stamps counter, the edited Reward and the Asset pack", () => {
    expect(stampsProtocolField("counters.stamps.welcome", program)).toBe("welcome");
    expect(stampsProtocolField("counters.stamps.cooldownMinutes", program)).toBe("cooldownMinutes");
    expect(stampsProtocolField("counters.stamps.expireAfterDays", program)).toBe("expireAfterDays");
    expect(stampsProtocolField("rewards.1.cost", program)).toBe("reward.cost");
    expect(stampsProtocolField("rewards.1.attrs.public.title", program)).toBe("reward.title");
    expect(stampsProtocolField("assetPack", program)).toBe("assetPack");
  });

  it("ignores values the editor does not show", () => {
    expect(stampsProtocolField("rewards.0.cost", program)).toBeUndefined();
    expect(stampsProtocolField("counters.visits.welcome", program)).toBeUndefined();
    expect(stampsProtocolField("counters.stamps.carryOver", program)).toBeUndefined();
    expect(stampsProtocolField("locationIds.0", program)).toBeUndefined();
  });
});
