import type { ConfigErrors, CounterConfigLike, ProgramLike, RewardLike } from "../types.ts";
import { rewardTitle } from "../stamps/card.ts";
import { pointsCounter } from "./card.ts";

export type PointsReward = { id: string; title: string; cost: number };

/** What the Owner edits for a points Program: the `points` counter and its rewards. */
export type PointsConfig = {
  /** Cashback percent of the receipt, 0.01…100 with two decimals (`earn.basisPoints` / 100). */
  earnPercent: number;
  /** Paying part of the receipt with points (`spend`). */
  discount: { enabled: boolean; maxPercent: number };
  /** The showcase; a new reward has `id: ""` until it is written (`reward-N`). */
  rewards: PointsReward[];
  welcome: number;
  maxPerOperation?: number;
  maxPerDay?: number;
  /** `null` — the balance never expires. */
  expireAfterDays: number | null;
};

export type PointsConfigField =
  | "earnPercent"
  | "discount.maxPercent"
  | "rewards"
  | `rewards.${number}.title`
  | `rewards.${number}.cost`
  | "welcome"
  | "maxPerOperation"
  | "maxPerDay"
  | "expireAfterDays";

export const maxPointsRewards = 20;

export const defaultPointsConfig: PointsConfig = {
  earnPercent: 5,
  discount: { enabled: true, maxPercent: 30 },
  rewards: [],
  welcome: 0,
  expireAfterDays: null,
};

export const percentToBasisPoints = (percent: number) => Math.round(percent * 100);
export const basisPointsToPercent = (basisPoints: number) => basisPoints / 100;

const pointsRewards = (program: ProgramLike) => program.rewards.filter((reward) => reward.counter === pointsCounter);

/** Reads the editable fields; missing fields get defaults. */
export function fromProgramConfig(program: ProgramLike): PointsConfig {
  const counter: CounterConfigLike = program.counters[pointsCounter] ?? {};
  const config: PointsConfig = {
    earnPercent: counter.earn ? basisPointsToPercent(counter.earn.basisPoints) : defaultPointsConfig.earnPercent,
    discount: counter.spend
      ? { enabled: true, maxPercent: counter.spend.maxPercent }
      : { enabled: program.counters[pointsCounter] === undefined, maxPercent: defaultPointsConfig.discount.maxPercent },
    rewards: pointsRewards(program).map((reward) => ({ id: reward.id, title: rewardTitle(reward) ?? "", cost: reward.cost })),
    welcome: counter.welcome ?? 0,
    expireAfterDays: counter.expireAfterDays ?? null,
  };
  if (counter.maxPerOperation !== undefined) config.maxPerOperation = counter.maxPerOperation;
  if (counter.maxPerDay !== undefined) config.maxPerDay = counter.maxPerDay;
  return config;
}

/**
 * Writes the edited fields into `base` (or a new Program config). Everything
 * else of `base` is kept: other counters, other rewards, unknown keys and attrs.
 * Points rewards removed in the editor are removed; new ones get the first free `reward-N`.
 */
export function toProgramConfig(config: PointsConfig, base?: ProgramLike): ProgramLike {
  const {
    welcome: _welcome,
    maxPerOperation: _maxPerOperation,
    maxPerDay: _maxPerDay,
    spend: _spend,
    expireAfterDays: _expireAfterDays,
    ...baseCounter
  } = base?.counters[pointsCounter] ?? {};
  // Earn and spend need carry-over: points beyond a reward stay on the balance.
  const counter: CounterConfigLike = { ...baseCounter, carryOver: true, earn: { basisPoints: percentToBasisPoints(config.earnPercent) } };
  if (config.welcome > 0) counter.welcome = config.welcome;
  if (config.maxPerOperation !== undefined) counter.maxPerOperation = config.maxPerOperation;
  if (config.maxPerDay !== undefined) counter.maxPerDay = config.maxPerDay;
  if (config.discount.enabled) counter.spend = { maxPercent: config.discount.maxPercent };
  if (config.expireAfterDays !== null) counter.expireAfterDays = config.expireAfterDays;

  const baseRewards = base?.rewards ?? [];
  const taken = new Set([...baseRewards.map((reward) => reward.id), ...config.rewards.map((reward) => reward.id)]);
  const freeId = () => {
    let n = 1;
    while (taken.has(`reward-${n}`)) n += 1;
    taken.add(`reward-${n}`);
    return `reward-${n}`;
  };
  const written = config.rewards.map((edited): RewardLike => {
    const existing = edited.id === "" ? undefined : baseRewards.find((reward) => reward.counter === pointsCounter && reward.id === edited.id);
    return {
      ...existing,
      id: edited.id === "" ? freeId() : edited.id,
      counter: pointsCounter,
      cost: edited.cost,
      attrs: { ...existing?.attrs, public: { ...existing?.attrs?.public, title: edited.title.trim() } },
    };
  });
  const byId = new Map(written.map((reward) => [reward.id, reward]));
  const kept = baseRewards.flatMap((reward) => {
    if (reward.counter !== pointsCounter) return [reward];
    const edited = byId.get(reward.id);
    if (!edited) return [];
    byId.delete(reward.id);
    return [edited];
  });

  return {
    ...base,
    mechanic: "points",
    counters: { ...base?.counters, [pointsCounter]: counter },
    rewards: [...kept, ...byId.values()],
  };
}

const isPositiveInteger = (value: number) => Number.isInteger(value) && value >= 1;
const isIntegerIn = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;

/** Pre-check before saving; mirrors the protocol rules plus editor rules (titles, a way to spend). */
export function validatePointsConfig(config: PointsConfig): ConfigErrors {
  const errors: Partial<Record<PointsConfigField, ConfigErrors[string]>> = {};
  const basisPoints = config.earnPercent * 100;
  if (!Number.isFinite(basisPoints) || Math.abs(basisPoints - Math.round(basisPoints)) > 1e-6 || !isIntegerIn(Math.round(basisPoints), 1, 10000)) {
    errors.earnPercent = "error.earnPercent";
  }
  if (config.discount.enabled && !isIntegerIn(config.discount.maxPercent, 1, 100)) errors["discount.maxPercent"] = "error.maxPercent";
  if (!config.discount.enabled && config.rewards.length === 0) errors.rewards = "error.noWayToSpend";
  if (config.rewards.length > maxPointsRewards) errors.rewards = "error.tooManyRewards";
  config.rewards.forEach((reward, index) => {
    if (reward.title.trim() === "") errors[`rewards.${index}.title`] = "error.required";
    if (!isPositiveInteger(reward.cost)) errors[`rewards.${index}.cost`] = "error.positiveInteger";
  });
  const costs = config.rewards.map((reward) => reward.cost).filter(isPositiveInteger);
  const cheapest = costs.length > 0 ? Math.min(...costs) : Infinity;
  if (!Number.isInteger(config.welcome) || config.welcome < 0 || (config.welcome > 0 && config.welcome >= cheapest)) {
    errors.welcome = "error.welcome";
  }
  if (config.maxPerOperation !== undefined && !isPositiveInteger(config.maxPerOperation)) errors.maxPerOperation = "error.positiveInteger";
  if (config.maxPerDay !== undefined && !isPositiveInteger(config.maxPerDay)) errors.maxPerDay = "error.positiveInteger";
  if (config.expireAfterDays !== null && !isIntegerIn(config.expireAfterDays, 7, 730)) errors.expireAfterDays = "error.expireAfterDays";
  return errors;
}

const counterFields: Readonly<Record<string, PointsConfigField>> = {
  earn: "earnPercent",
  "earn.basisPoints": "earnPercent",
  spend: "discount.maxPercent",
  "spend.maxPercent": "discount.maxPercent",
  welcome: "welcome",
  maxPerOperation: "maxPerOperation",
  maxPerDay: "maxPerDay",
  expireAfterDays: "expireAfterDays",
};

/** Editor field of a server `VALIDATION_FAILED` path; only the points counter and its rewards map. */
export function pointsProtocolField(path: string, program: ProgramLike): PointsConfigField | undefined {
  if (path === "rewards") return "rewards";
  const counter = /^counters\.points\.(.+)$/.exec(path)?.[1];
  if (counter !== undefined) return Object.hasOwn(counterFields, counter) ? counterFields[counter] : undefined;
  const reward = /^rewards\.(\d+)\.(cost|attrs)(?:\.|$)/.exec(path);
  if (!reward) return undefined;
  const target = program.rewards[Number(reward[1])];
  if (!target || target.counter !== pointsCounter) return undefined;
  const index = pointsRewards(program).indexOf(target);
  return reward[2] === "cost" ? `rewards.${index}.cost` : `rewards.${index}.title`;
}
