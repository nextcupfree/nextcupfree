// Program config invariants (docs/protocol.md, "Лимиты программы").
import { invalid as invalidField } from "../platform/errors.ts";
import type { S } from "../store/store.ts";
import { validateBirthday } from "./birthday.ts";
import { validateHappyHours } from "./happy-hours.ts";
import { validateOffer } from "./offer.ts";
import { validateReferral } from "./referral.ts";
import { validateExpiring, validateReminders } from "./reminder.ts";
import { validateTiers } from "./tiers.ts";

type Config = Pick<S["ProgramConfig"], "counters" | "rewards" | "reminders"> & {
  referral?: S["ReferralConfig"] | undefined;
  tiers?: S["TiersConfig"] | undefined;
  happyHours?: S["HappyHoursConfig"] | undefined;
  birthday?: S["BirthdayConfig"] | undefined;
};

/**
 * Checks rewards reference counters, reward ids are unique, `welcome` < cheapest reward, `earn`
 * and `spend` come with `carryOver`, the Reminder rules (`expiring` needs an expiring counter), the
 * referral, tiers, happy hours and birthday blocks.
 */
export function validateProgramConfig(config: Config, prefix = ""): void {
  validateReminders(config.reminders, prefix);
  const invalid = (field: string, message: string) => invalidField(`${prefix}${field}`, message);
  const ids = new Set<string>();
  config.rewards.forEach((reward, i) => {
    if (!(reward.counter in config.counters)) throw invalid(`rewards.${i}.counter`, `unknown counter ${reward.counter}`);
    if (ids.has(reward.id)) throw invalid(`rewards.${i}.id`, `duplicate reward id ${reward.id}`);
    ids.add(reward.id);
  });
  for (const [name, counter] of Object.entries(config.counters)) {
    const welcome = counter.welcome ?? 0;
    if (welcome === 0) continue;
    const cheapest = cheapestReward(config.rewards, name);
    if (cheapest !== undefined && welcome >= cheapest) {
      throw invalid(`counters.${name}.welcome`, `welcome must be less than the cheapest reward (${cheapest})`);
    }
  }
  for (const [name, counter] of Object.entries(config.counters)) {
    if ((counter.earn || counter.spend) && counter.carryOver !== true) {
      throw invalid(`counters.${name}.carryOver`, "earn and spend need carryOver: true");
    }
  }
  const expiring = Object.values(config.counters).flatMap((c) => (c.expireAfterDays === undefined ? [] : [c.expireAfterDays]));
  validateExpiring(config.reminders, expiring, prefix);
  const winBackOffer = config.reminders?.winBack?.offer;
  if (winBackOffer) validateOffer(config, winBackOffer, `${prefix}reminders.winBack.offer`);
  validateReferral(config, prefix);
  validateTiers(config, prefix);
  validateHappyHours(config, prefix);
  validateBirthday(config, prefix);
}

export function cheapestReward(rewards: S["Reward"][], counter: string): number | undefined {
  const costs = rewards.filter((r) => r.counter === counter).map((r) => r.cost);
  return costs.length ? Math.min(...costs) : undefined;
}

export function largestReward(rewards: S["Reward"][], counter: string): number | undefined {
  const costs = rewards.filter((r) => r.counter === counter).map((r) => r.cost);
  return costs.length ? Math.max(...costs) : undefined;
}
