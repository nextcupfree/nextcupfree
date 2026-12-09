// Expiry of a balance (docs/protocol.md, «Баллы, чеки и сгорание»): the whole balance of a
// counter with `expireAfterDays` expires that many days after its last change.
import type { S } from "../store/store.ts";

export const dayMs = 86400_000;

/** When a balance expires, or undefined when it never does (no expiry, empty, never changed). */
export function expiresAt(config: Pick<S["CounterConfig"], "expireAfterDays">, balance: number, changedAt: number | undefined): number | undefined {
  if (config.expireAfterDays === undefined || balance <= 0 || changedAt === undefined) return undefined;
  return changedAt + config.expireAfterDays * dayMs;
}
