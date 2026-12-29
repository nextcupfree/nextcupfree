// Server bonuses of a staff accrual (ADR-0012…ADR-0015, ADR-0020): Tier, happy hour, birthday, referral, partner, survey and offer bonuses. A bonus never refuses
// the accrual: without carry-over it is cut to the room under the largest reward, and none is written at 0.
import type { App } from "../app.ts";
import { largestReward } from "../models/program.ts";
import { cutToRoom } from "../models/referral.ts";
import { logger } from "../platform/log.ts";
import type { CustomerRec, OperationRec, ProgramRec } from "../store/store.ts";
import { applyOperation, balanceOf } from "./customers.ts";
import { expireBalanceIfDue } from "./expiry.ts";

const log = logger("bonuses");

export type Bonus = { op: OperationRec; balance: number; customer: CustomerRec };

/** Writes a bonus Operation of `kind` on a counter of the program, cut to the room left; undefined when none. */
export function writeBonus(
  app: App,
  program: ProgramRec,
  customer: CustomerRec,
  counter: string,
  kind: "tier" | "referral" | "happyHour" | "birthday" | "partner" | "survey" | "offer",
  amount: number,
  by: { staffId?: string; registerId?: string } = {},
): Bonus | undefined {
  const config = program.counters[counter];
  if (!config || amount <= 0) return undefined;
  expireBalanceIfDue(app, customer, program.id, counter);
  const balance = balanceOf(customer, program.id, counter);
  const cap = config.carryOver === true ? undefined : largestReward(program.rewards, counter);
  const room = cutToRoom(amount, balance, cap);
  if (room !== amount) log.debug("bonus cut", { kind, customerId: customer.id, counter, amount, room });
  if (room <= 0) return undefined;
  const applied = applyOperation(app, {
    businessId: program.businessId,
    customerId: customer.id,
    programId: program.id,
    counter,
    kind,
    amount: room,
    ...by,
  });
  return { ...applied, customer };
}
