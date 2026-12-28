// Program templates of the Quick start: ready stamps settings by type of business.
// Titles are written in the Owner's language when the Program is created (`messages.ts`).
import type { StampsConfig } from "@nextcupfree/mechanics";

export const templateIds = ["coffee", "bakery", "salon", "other"] as const;
export type TemplateId = (typeof templateIds)[number];

type TemplateConfig = Omit<StampsConfig, "reward"> & { cost: number };

const common = { carryOver: false, cooldownMinutes: 0, expireAfterDays: null };
const counter = { ...common, welcome: 1, maxPerOperation: 3, maxPerDay: 5 };

export const templates: Record<TemplateId, TemplateConfig> = {
  coffee: { ...counter, assetPack: "coffee-classic", cost: 6 },
  bakery: { ...counter, assetPack: "bakery-croissant", cost: 8 },
  // One visit is one Stamp: services are rarer and dearer than a cup of coffee.
  salon: { ...common, welcome: 0, maxPerOperation: 1, maxPerDay: 1, assetPack: "simple-star", cost: 5 },
  other: { ...counter, assetPack: "simple-star", cost: 6 },
};

/** The stamps config of a template with the Reward the Owner checked; `welcome` stays below its cost. */
export function templateConfig(id: TemplateId, reward: { title: string; cost: number }): StampsConfig {
  const { cost: _cost, ...rest } = templates[id];
  return { ...rest, welcome: Math.max(0, Math.min(rest.welcome, reward.cost - 1)), reward: { id: "reward-1", ...reward } };
}
