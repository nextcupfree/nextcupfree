// Tier bonus of a staff accrual (docs/protocol.md «Уровни»).
import type { App } from "../app.ts";
import { hasFeature, tiersFeature } from "../models/plan.ts";
import { tierBonus } from "../models/tiers.ts";
import { logger } from "../platform/log.ts";
import type { BusinessRec, CustomerRec, OperationRec, ProgramRec } from "../store/store.ts";
import { type Bonus, writeBonus } from "./bonuses.ts";
import { customerTier, planOf } from "./views.ts";

const log = logger("tiers");

/** After the `accrual` is written: its Tier bonus when the plan has `tiers` and the Customer has a level. */
export function tierBonusOf(app: App, business: BusinessRec, program: ProgramRec, customer: CustomerRec, accrual: OperationRec): Bonus | undefined {
  if (!program.tiers) return undefined;
  const plan = planOf(app, business.id);
  if (!plan || !hasFeature(plan, tiersFeature)) {
    log.debug("no tier bonus: plan without tiers", { programId: program.id });
    return undefined;
  }
  const tier = customerTier(app, customer, program);
  const level = program.tiers.levels.find((l) => l.id === tier?.level);
  const amount = level ? tierBonus(accrual.amount, level.bonusPercent) : 0;
  log.debug("tier", { programId: program.id, basis: program.tiers.basis, value: tier?.value, level: level?.id ?? null, bonus: amount });
  if (!level || amount <= 0) return undefined;
  const by = { ...(accrual.staffId ? { staffId: accrual.staffId } : {}), ...(accrual.registerId ? { registerId: accrual.registerId } : {}) };
  return writeBonus(app, program, customer, accrual.counter, "tier", amount, by);
}
