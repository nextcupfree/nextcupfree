// Redemptions (ADR-0002): staff request → Service notification with a one-time
// confirmToken → the guest confirms within 5 minutes; counters change only then.
import type { App } from "../app.ts";
import { confirmTexts, isDue, redemptionTtlMs } from "../models/redemption.ts";
import { Failure, forbidden, invalid, notFound, unauthenticated } from "../platform/errors.ts";
import type { Ctx } from "../platform/http.ts";
import { newId, newToken } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import { recordNotification } from "../push/outbox.ts";
import { allowedDiscount } from "../models/points.ts";
import type { CustomerRec, ProgramRec, RedemptionRec, S } from "../store/store.ts";
import { customerFor, type GuestCaller, maybeGuest, maybeStaff, programFor, registerFor, type StaffCaller } from "./access.ts";
import { applyOperation, balanceOf, publishToGuest, publishToRegisters } from "./customers.ts";
import { expireBalanceIfDue } from "./expiry.ts";
import { businessLocale } from "./locales.ts";
import { guestCustomer, hasPushSubscription, isPushReady, operation, redemption as view, staffCustomer } from "./views.ts";

const log = logger("redemption");
const sweepMs = 1000;

function emit(app: App, r: RedemptionRec, type: string, balance?: number): void {
  const customer = app.store.customers.get(r.customerId);
  if (!customer) return;
  const extra = balance === undefined ? {} : { balance };
  if (r.registerId) publishToRegisters(app, [r.registerId], type, { redemption: view(r), customer: staffCustomer(app, customer), ...extra });
  publishToGuest(app, customer.guestId, type, { redemption: view(r), customer: guestCustomer(app, customer), ...extra });
}

function transition(r: RedemptionRec, to: RedemptionRec["status"]): void {
  log.info("transition", { id: r.id, from: r.status, to });
  r.status = to;
  delete r.confirmToken;
}

/** Expires a pending redemption whose time is up (lazily and from the sweeper); emits once. */
export function expireIfDue(app: App, r: RedemptionRec): void {
  if (!isDue(r, app.clock.now())) return;
  transition(r, "expired");
  emit(app, r, "redemption.expired");
}

export function startSweeper(app: App): () => void {
  const timer = setInterval(() => {
    for (const r of app.store.redemptions.values()) {
      if (!isDue(r, app.clock.now())) continue;
      log.debug("sweeper expires", { id: r.id });
      expireIfDue(app, r);
    }
  }, sweepMs);
  // A browser timer is a number without `unref`.
  timer.unref?.();
  return () => clearInterval(timer);
}

/** The `redemption.confirm` texts in the Owner's language: the reward title, or the discount on the receipt. */
function textsOf(app: App, r: RedemptionRec): { title: string; body: string } {
  const locale = businessLocale(app, r.businessId, "redemption.confirm");
  if (r.kind === "discount") return confirmTexts(locale, { kind: "discount", cost: r.cost, receiptAmount: r.receiptAmount ?? 0 });
  const reward = app.store.programs.get(r.programId)?.rewards.find((x) => x.id === r.rewardId);
  const title = reward?.attrs?.public?.["title"];
  return confirmTexts(locale, { kind: "reward", rewardTitle: typeof title === "string" ? title : (r.rewardId ?? "") });
}

function notify(app: App, r: RedemptionRec): void {
  const { title, body } = textsOf(app, r);
  recordNotification(app, r.customerId, {
    kind: "redemption.confirm",
    title,
    body,
    url: `/redemptions/${r.id}`,
    businessId: r.businessId,
    redemptionId: r.id,
    confirmToken: r.confirmToken ?? "",
  }, { businessId: r.businessId });
}

type Wanted = { kind: "reward"; rewardId: string; counter: string; cost: number } | { kind: "discount"; counter: string; cost: number; receiptAmount: number };

/** The form of a request: a Reward or a Points discount, checked in protocol order up to the balance. */
function wantedOf(app: App, customer: CustomerRec, program: ProgramRec, input: S["RedemptionRequestInput"]): Wanted {
  const discountFields = [input.counter, input.amount, input.receiptAmount].filter((v) => v !== undefined).length;
  const isReward = input.rewardId !== undefined && discountFields === 0;
  const isDiscount = input.rewardId === undefined && discountFields === 3;
  if (!isReward && !isDiscount) throw invalid("rewardId", "give either rewardId or counter, amount and receiptAmount");
  if (isReward) {
    const reward = program.rewards.find((r) => r.id === input.rewardId);
    if (!reward) throw invalid("rewardId", `program has no reward ${input.rewardId}`);
    if (!program.active) throw invalid("programId", "program is not active");
    expireBalanceIfDue(app, customer, program.id, reward.counter);
    return { kind: "reward", rewardId: reward.id, counter: reward.counter, cost: reward.cost };
  }
  const counter = input.counter ?? "";
  const amount = input.amount ?? 0;
  const receiptAmount = input.receiptAmount ?? 0;
  if (!program.active) throw invalid("programId", "program is not active");
  const config = program.counters[counter];
  if (!config) throw invalid("counter", `program has no counter ${counter}`);
  if (!config.spend) throw invalid("counter", `counter ${counter} has no spend rule`, { reason: "noSpendRule" });
  expireBalanceIfDue(app, customer, program.id, counter);
  const allowed = allowedDiscount(receiptAmount, config.spend.maxPercent);
  if (amount > allowed) throw invalid("amount", "the discount is above the share of the receipt", { reason: "overMaxPercent", allowed });
  return { kind: "discount", counter, cost: amount, receiptAmount };
}

export function request(app: App, caller: StaffCaller, input: S["RedemptionRequestInput"]): S["RedemptionResult"] {
  const businessId = caller.business.id;
  const customer = customerFor(app, businessId, input.customerId);
  const program = programFor(app, businessId, input.programId);
  const register = input.registerId === undefined ? undefined : registerFor(app, caller, input.registerId);
  const wanted = wantedOf(app, customer, program, input);
  log.debug("redemption checks", { customerId: customer.id, kind: wanted.kind, counter: wanted.counter, cost: wanted.cost });

  const balance = balanceOf(customer, program.id, wanted.counter);
  if (balance < wanted.cost) throw new Failure("INSUFFICIENT_BALANCE", "balance is below the cost", { balance, cost: wanted.cost });
  if (!isPushReady(app, customer)) throw new Failure("PUSH_REQUIRED", "the customer is not push-ready");

  for (const prev of app.store.redemptions.values()) {
    if (prev.customerId !== customer.id || prev.programId !== program.id) continue;
    expireIfDue(app, prev);
    if (prev.status !== "pending") continue;
    transition(prev, "cancelled");
    emit(app, prev, "redemption.expired");
  }

  const now = app.clock.now();
  const r: RedemptionRec = {
    id: newId("rdm"),
    businessId,
    customerId: customer.id,
    programId: program.id,
    kind: wanted.kind,
    ...(wanted.kind === "reward" ? { rewardId: wanted.rewardId } : { receiptAmount: wanted.receiptAmount }),
    counter: wanted.counter,
    cost: wanted.cost,
    status: "pending",
    staffId: caller.staff.id,
    ...(register ? { registerId: register.id } : {}),
    requestedAt: now,
    expiresAt: now + redemptionTtlMs,
    confirmToken: newToken(24),
  };
  app.store.redemptions.set(r.id, r);
  log.info("requested", { id: r.id, customerId: customer.id, kind: r.kind, rewardId: r.rewardId, cost: r.cost });
  notify(app, r);
  emit(app, r, "redemption.requested");
  return { redemption: view(r) };
}

function pending(app: App, r: RedemptionRec): void {
  expireIfDue(app, r);
  if (r.status !== "pending") throw invalid("redemptionId", `redemption is ${r.status}`);
}

/** The guest of the Customer or staff of the business. */
export function resend(app: App, ctx: Ctx, redemptionId: string): S["RedemptionResult"] {
  const r = app.store.redemptions.get(redemptionId);
  const staff = maybeStaff(ctx);
  const guest = staff ? undefined : maybeGuest(ctx);
  if (!staff && !guest) throw unauthenticated();
  const customer = r && app.store.customers.get(r.customerId);
  if (!r || !customer) throw notFound("redemption");
  if (staff && r.businessId !== staff.business.id) throw notFound("redemption");
  if (guest && customer.guestId !== guest.guest.id) throw notFound("redemption");
  pending(app, r);
  if (!hasPushSubscription(app, customer)) throw new Failure("PUSH_REQUIRED", "the customer has no Push subscription");
  r.confirmToken = newToken(24);
  log.info("resent", { id: r.id, by: staff ? "staff" : "guest" });
  notify(app, r);
  return { redemption: view(r) };
}

export function cancel(app: App, caller: StaffCaller, redemptionId: string): S["RedemptionResult"] {
  const r = app.store.redemptions.get(redemptionId);
  if (!r || r.businessId !== caller.business.id) throw notFound("redemption");
  pending(app, r);
  transition(r, "cancelled");
  emit(app, r, "redemption.expired");
  return { redemption: view(r) };
}

export function confirm(app: App, caller: GuestCaller, redemptionId: string, token: string): S["RedemptionResult"] {
  const r = app.store.redemptions.get(redemptionId);
  const customer = r && app.store.customers.get(r.customerId);
  if (!r || !customer || customer.guestId !== caller.guest.id) throw notFound("redemption");
  pending(app, r);
  if (token !== r.confirmToken) {
    log.warn("wrong confirm token", { id: r.id });
    throw forbidden("wrong confirmation token");
  }
  expireBalanceIfDue(app, customer, r.programId, r.counter);
  const balance = balanceOf(customer, r.programId, r.counter);
  if (balance < r.cost) throw new Failure("INSUFFICIENT_BALANCE", "balance is below the reward cost", { balance, cost: r.cost });
  const applied = applyOperation(app, {
    businessId: r.businessId,
    customerId: customer.id,
    programId: r.programId,
    counter: r.counter,
    kind: "redemption",
    amount: -r.cost,
    ...(r.staffId ? { staffId: r.staffId } : {}),
    ...(r.registerId ? { registerId: r.registerId } : {}),
    ...(r.receiptAmount !== undefined ? { receiptAmount: r.receiptAmount } : {}),
  });
  r.operationId = applied.op.id;
  r.confirmedAt = app.clock.now();
  transition(r, "confirmed");
  emit(app, r, "redemption.confirmed", applied.balance);
  return { redemption: view(r) };
}

export function adjust(app: App, caller: StaffCaller, input: S["OperationAdjustInput"]): S["AccrualResult"] {
  const customer = customerFor(app, caller.business.id, input.customerId);
  const program = programFor(app, caller.business.id, input.programId);
  if (!program.counters[input.counter]) throw invalid("counter", `program has no counter ${input.counter}`);
  expireBalanceIfDue(app, customer, program.id, input.counter);
  const balance = balanceOf(customer, program.id, input.counter);
  if (balance + input.amount < 0) throw new Failure("INSUFFICIENT_BALANCE", "the balance cannot become negative", { balance });
  const applied = applyOperation(app, {
    businessId: caller.business.id,
    customerId: customer.id,
    programId: program.id,
    counter: input.counter,
    kind: "adjustment",
    amount: input.amount,
    staffId: caller.staff.id,
    reason: input.reason,
  });
  return { operation: operation(applied.op), balance: applied.balance };
}
