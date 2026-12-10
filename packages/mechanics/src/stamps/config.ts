import { defaultAssetPackId, getAssetPack } from "@nextcupfree/assets";
import type { ConfigErrors, CounterConfigLike, ProgramLike, RewardLike } from "../types.ts";
import { rewardTitle, stampsCounter } from "./card.ts";

/** What the Owner edits for a stamps Program: the `stamps` counter and its (first) reward. */
export type StampsConfig = {
  assetPack: string;
  reward: { id: string; title: string; cost: number };
  welcome: number;
  carryOver: boolean;
  maxPerOperation?: number;
  maxPerDay?: number;
  /** "One Stamp per N hours" is N·60. */
  cooldownMinutes: number;
  /** `null` — Stamps never expire. */
  expireAfterDays: number | null;
};

export type StampsConfigField =
  | "assetPack"
  | "reward.title"
  | "reward.cost"
  | "welcome"
  | "maxPerOperation"
  | "maxPerDay"
  | "cooldownMinutes"
  | "expireAfterDays";

/** Defaults for a new Program: the docs/protocol.md example (one welcome Stamp, limits 3 per accrual and 5 per 24 hours). */
export const defaultStampsConfig: StampsConfig = {
  assetPack: defaultAssetPackId,
  reward: { id: "reward-1", title: "", cost: 6 },
  welcome: 1,
  carryOver: false,
  maxPerOperation: 3,
  maxPerDay: 5,
  cooldownMinutes: 0,
  expireAfterDays: null,
};

function firstStampsReward(program: ProgramLike): RewardLike | undefined {
  return program.rewards.find((reward) => reward.counter === stampsCounter);
}

/** `reward-N` not used by any reward of the Program (reward ids are unique within a Program). */
function freeRewardId(program: ProgramLike): string {
  const taken = new Set(program.rewards.map((reward) => reward.id));
  let n = 1;
  while (taken.has(`reward-${n}`)) n += 1;
  return `reward-${n}`;
}

/** Reads the editable fields; missing fields get defaults. */
export function fromProgramConfig(program: ProgramLike): StampsConfig {
  const counter: CounterConfigLike = program.counters[stampsCounter] ?? {};
  const reward = firstStampsReward(program);
  const config: StampsConfig = {
    assetPack: program.assetPack ?? defaultStampsConfig.assetPack,
    reward: reward
      ? { id: reward.id, title: rewardTitle(reward) ?? "", cost: reward.cost }
      : { ...defaultStampsConfig.reward, id: freeRewardId(program) },
    welcome: counter.welcome ?? 0,
    carryOver: counter.carryOver ?? false,
    cooldownMinutes: counter.cooldownMinutes ?? 0,
    expireAfterDays: counter.expireAfterDays ?? null,
  };
  if (counter.maxPerOperation !== undefined) config.maxPerOperation = counter.maxPerOperation;
  if (counter.maxPerDay !== undefined) config.maxPerDay = counter.maxPerDay;
  return config;
}

/**
 * Writes the edited fields into `base` (or a new Program config). Everything
 * else of `base` is kept: other counters, other rewards, unknown keys and attrs.
 */
export function toProgramConfig(config: StampsConfig, base?: ProgramLike): ProgramLike {
  const {
    maxPerOperation: _maxPerOperation,
    maxPerDay: _maxPerDay,
    expireAfterDays: _expireAfterDays,
    ...baseCounter
  } = base?.counters[stampsCounter] ?? {};
  const counter: CounterConfigLike = {
    ...baseCounter,
    welcome: config.welcome,
    carryOver: config.carryOver,
    cooldownMinutes: config.cooldownMinutes,
  };
  if (config.maxPerOperation !== undefined) counter.maxPerOperation = config.maxPerOperation;
  if (config.maxPerDay !== undefined) counter.maxPerDay = config.maxPerDay;
  if (config.expireAfterDays !== null) counter.expireAfterDays = config.expireAfterDays;

  const baseRewards = base?.rewards ?? [];
  const edited = baseRewards.find((reward) => reward.counter === stampsCounter && reward.id === config.reward.id);
  const reward: RewardLike = {
    ...edited,
    id: config.reward.id,
    counter: stampsCounter,
    cost: config.reward.cost,
    attrs: { ...edited?.attrs, public: { ...edited?.attrs?.public, title: config.reward.title.trim() } },
  };
  const rewards = edited
    ? baseRewards.map((existing) => (existing === edited ? reward : existing))
    : [...baseRewards, reward];

  return {
    ...base,
    mechanic: "stamps",
    assetPack: config.assetPack,
    counters: { ...base?.counters, [stampsCounter]: counter },
    rewards,
  };
}

const isPositiveInteger = (value: number) => Number.isInteger(value) && value >= 1;

/** Pre-check before saving; mirrors the protocol rules plus "reward title is required" (editor rule). */
export function validateStampsConfig(config: StampsConfig): ConfigErrors {
  const errors: Partial<Record<StampsConfigField, ConfigErrors[string]>> = {};
  if (!getAssetPack(config.assetPack)) errors.assetPack = "error.assetPack";
  if (config.reward.title.trim() === "") errors["reward.title"] = "error.required";
  if (!isPositiveInteger(config.reward.cost)) errors["reward.cost"] = "error.positiveInteger";
  if (!Number.isInteger(config.welcome) || config.welcome < 0 || config.welcome >= config.reward.cost) {
    errors.welcome = "error.welcome";
  }
  if (config.maxPerOperation !== undefined && !isPositiveInteger(config.maxPerOperation)) {
    errors.maxPerOperation = "error.positiveInteger";
  }
  if (config.maxPerDay !== undefined && !isPositiveInteger(config.maxPerDay)) errors.maxPerDay = "error.positiveInteger";
  if (!Number.isInteger(config.cooldownMinutes) || config.cooldownMinutes < 0) errors.cooldownMinutes = "error.nonNegative";
  if (config.expireAfterDays !== null && !(Number.isInteger(config.expireAfterDays) && config.expireAfterDays >= 7 && config.expireAfterDays <= 730)) {
    errors.expireAfterDays = "error.expireAfterDays";
  }
  return errors;
}

const counterFields = new Set<StampsConfigField>(["welcome", "maxPerOperation", "maxPerDay", "cooldownMinutes", "expireAfterDays"]);

/** Editor field of a server `VALIDATION_FAILED` path; only the counter and the Reward this editor owns map. */
export function stampsProtocolField(path: string, program: ProgramLike): StampsConfigField | undefined {
  if (path === "assetPack") return "assetPack";
  const counter = /^counters\.stamps\.([A-Za-z]+)$/.exec(path)?.[1];
  if (counter !== undefined) return counterFields.has(counter as StampsConfigField) ? (counter as StampsConfigField) : undefined;
  const reward = /^rewards\.(\d+)\.(cost|attrs)(?:\.|$)/.exec(path);
  if (!reward || program.rewards[Number(reward[1])] !== firstStampsReward(program)) return undefined;
  return reward[2] === "cost" ? "reward.cost" : "reward.title";
}
