// Referrals (docs/protocol.md «Приглашение друга»): config checks, codes, the settlement decision and
// the carry-over cut of server bonuses.
import { randomBytes } from "node:crypto";
import { invalid as invalidField } from "../platform/errors.ts";
import type { S } from "../store/store.ts";
import { cheapestReward } from "./program.ts";

type Config = { counters: Record<string, S["CounterConfig"]>; rewards: S["Reward"][]; referral?: S["ReferralConfig"] | undefined };

/** `counter` exists; `welcome + friendBonus` of that counter stays below its cheapest reward. */
export function validateReferral(config: Config, prefix = ""): void {
  const referral = config.referral;
  if (!referral) return;
  const invalid = (field: string, message: string) => invalidField(`${prefix}referral.${field}`, message);
  const counter = config.counters[referral.counter];
  if (!counter) throw invalid("counter", `unknown counter ${referral.counter}`);
  const cheapest = cheapestReward(config.rewards, referral.counter);
  if (cheapest !== undefined && (counter.welcome ?? 0) + referral.friendBonus >= cheapest) {
    throw invalid("friendBonus", `welcome + friendBonus must be less than the cheapest reward (${cheapest})`);
  }
}

const crockford = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A Referral link code: 12 random Crockford base32 characters. */
export function newReferralCode(): string {
  let out = "";
  for (const b of randomBytes(12)) out += crockford[b % 32];
  return out;
}

export type SettlementInput = {
  /** The program of the friend's first staff accrual has `referral`. */
  programHasReferral: boolean;
  /** The effective plan has the feature `referrals`. */
  planHasReferrals: boolean;
  /** The referrer's Customer still exists. */
  referrerAlive: boolean;
  /** Referral bonuses the referrer got in the rolling 30 days. */
  referrerBonuses30Days: number;
  maxPer30Days: number;
};
export type Settlement = { status: "rewarded" | "capped" | "void"; friend: boolean; referrer: boolean };

/** Who gets a bonus with the friend's first staff accrual. */
export function settleReferral(i: SettlementInput): Settlement {
  if (!i.programHasReferral || !i.planHasReferrals) return { status: "void", friend: false, referrer: false };
  if (!i.referrerAlive || i.referrerBonuses30Days >= i.maxPer30Days) return { status: "capped", friend: true, referrer: false };
  return { status: "rewarded", friend: true, referrer: true };
}

/** A server bonus cut to the room under `cap` (the largest reward without carry-over); no cap keeps it. */
export function cutToRoom(bonus: number, balance: number, cap: number | undefined): number {
  if (cap === undefined) return bonus;
  return Math.max(0, Math.min(bonus, cap - balance));
}
