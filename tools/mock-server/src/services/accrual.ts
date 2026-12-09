// accrual.create: staff accrue units of a counter within the program limits.
import type { App } from "../app.ts";
import { checkAccrualLimits } from "../models/limits.ts";
import { pointsForReceipt } from "../models/points.ts";
import { invalid } from "../platform/errors.ts";
import { logger } from "../platform/log.ts";
import type { S } from "../store/store.ts";
import { customerFor, programFor, registerFor, type StaffCaller } from "./access.ts";
import { applyOperation, balanceOf, publishToGuest, publishToRegisters } from "./customers.ts";
import { expireBalanceIfDue } from "./expiry.ts";
import { operation, staffCustomer, guestCustomer } from "./views.ts";

const log = logger("accrual");

/** Units of an accrual: `amount`, or the cashback of `receiptAmount` by the counter's `earn` rule. */
function unitsOf(input: S["AccrualCreateInput"], config: S["CounterConfig"]): number {
  if (input.receiptAmount === undefined) return input.amount ?? 0;
  if (!config.earn) throw invalid("receiptAmount", `counter ${input.counter} has no earn rule`, { reason: "noEarnRule" });
  const units = pointsForReceipt(input.receiptAmount, config.earn.basisPoints);
  if (units < 1) throw invalid("receiptAmount", "the receipt gives no units", { reason: "tooSmall" });
  return units;
}

export function accrue(app: App, caller: StaffCaller, input: S["AccrualCreateInput"]): S["AccrualResult"] {
  if ((input.amount === undefined) === (input.receiptAmount === undefined)) throw invalid("amount", "give exactly one of amount and receiptAmount");
  const businessId = caller.business.id;
  const customer = customerFor(app, businessId, input.customerId);
  const program = programFor(app, businessId, input.programId);
  const register = input.registerId === undefined ? undefined : registerFor(app, caller, input.registerId);
  const config = program.counters[input.counter];
  if (!config) throw invalid("counter", `program has no counter ${input.counter}`);
  if (!program.active) throw invalid("programId", "program is not active");
  const amount = unitsOf(input, config);
  expireBalanceIfDue(app, customer, program.id, input.counter);

  const history = [...app.store.operations.values()]
    .filter((o) => o.kind === "accrual" && o.customerId === customer.id && o.programId === program.id && o.counter === input.counter)
    .map((o) => ({ amount: o.amount, createdAt: o.createdAt }));
  const balance = balanceOf(customer, program.id, input.counter);
  log.debug("checking limits", { customerId: customer.id, counter: input.counter, amount, receiptAmount: input.receiptAmount, balance, history: history.length });
  checkAccrualLimits({ config, rewards: program.rewards, counter: input.counter, balance, amount, history, now: app.clock.now() });

  const applied = applyOperation(app, {
    businessId,
    customerId: customer.id,
    programId: program.id,
    counter: input.counter,
    kind: "accrual",
    amount,
    staffId: caller.staff.id,
    ...(register ? { registerId: register.id } : {}),
    ...(input.receiptAmount !== undefined ? { receiptAmount: input.receiptAmount } : {}),
  });
  const result = { operation: operation(applied.op), balance: applied.balance };
  if (register) publishToRegisters(app, [register.id], "accrual.created", { ...result, customer: staffCustomer(app, customer) });
  publishToGuest(app, customer.guestId, "accrual.created", { ...result, customer: guestCustomer(app, customer) });
  return result;
}
