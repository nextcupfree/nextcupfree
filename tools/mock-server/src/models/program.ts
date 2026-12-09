// Program config invariants (docs/protocol.md, "Лимиты программы").
import { invalid as invalidField } from "../platform/errors.ts";
import type { S } from "../store/store.ts";
import { validateReminders } from "./reminder.ts";

type Config = Pick<S["ProgramConfig"], "counters" | "rewards" | "reminders">;

/** Checks rewards reference counters, reward ids are unique, `welcome` < cheapest reward and Reminder ranges. */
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
}

export function cheapestReward(rewards: S["Reward"][], counter: string): number | undefined {
  const costs = rewards.filter((r) => r.counter === counter).map((r) => r.cost);
  return costs.length ? Math.min(...costs) : undefined;
}

export function largestReward(rewards: S["Reward"][], counter: string): number | undefined {
  const costs = rewards.filter((r) => r.counter === counter).map((r) => r.cost);
  return costs.length ? Math.max(...costs) : undefined;
}
