import type { Context } from "./context.ts";
import type { Body, Ok, RedemptionRequestInput } from "./types.ts";

export type CommandOptions = {
  /** Reuse a key to repeat a call whose outcome is unknown; default: a new key per call. */
  idempotencyKey?: string;
};

/** Business commands (`POST /commands/<name>`), staff only. */
export function commands({ t }: Context) {
  const run = <R>(name: string, body: unknown, o: CommandOptions = {}): Promise<R> =>
    t.request("POST", `/commands/${name}`, { body, ...(o.idempotencyKey ? { idempotencyKey: o.idempotencyKey } : {}) });
  return {
    /**
     * Accrue units to a Customer: `amount` units, or `receiptAmount` kopecks
     * that the server turns into units by the counter's `earn` rule. Limits are checked in protocol order:
     * maxPerOperation, carryOver, cooldownMinutes, maxPerDay; a rejected
     * accrual is LIMIT_EXCEEDED with `limit` and `allowed`, never truncated.
     */
    accrualCreate: (input: Body<"accrualCreate">, o?: CommandOptions): Promise<Ok<"accrualCreate">> => run("accrual.create", input, o),
    /**
     * Ask the guest to confirm a Redemption of a Reward (`rewardId`) or a
     * Points discount (`counter`, `amount`, `receiptAmount`); needs a
     * push-ready Customer. One pending redemption at a time.
     */
    redemptionRequest: (input: RedemptionRequestInput, o?: CommandOptions): Promise<Ok<"redemptionRequest">> => run("redemption.request", input, o),
    redemptionResend: (input: Body<"redemptionResend">, o?: CommandOptions): Promise<Ok<"redemptionResend">> => run("redemption.resend", input, o),
    redemptionCancel: (input: Body<"redemptionCancel">, o?: CommandOptions): Promise<Ok<"redemptionCancel">> => run("redemption.cancel", input, o),
    /**
     * Record a Prepaid pack the guest paid for at the till. `units` and `price` are the terms the Cashier saw:
     * VALIDATION_FAILED with `price`/`changed` when the Pack type has other ones now.
     */
    packSell: (input: Body<"packSell">, o?: CommandOptions): Promise<Ok<"packSell">> => run("pack.sell", input, o),
    /** Write units off a pack; needs a Scan of this Register by the guest in the last 15 minutes, not a push-ready Customer. */
    packUse: (input: Body<"packUse">, o?: CommandOptions): Promise<Ok<"packUse">> => run("pack.use", input, o),
    /** Undo the last sale or write-off of a pack within 10 minutes. */
    packUndo: (input: Body<"packUndo">, o?: CommandOptions): Promise<Ok<"packUndo">> => run("pack.undo", input, o),
    /** Record the money given back and close the pack (Owner only). */
    packRefund: (input: Body<"packRefund">, o?: CommandOptions): Promise<Ok<"packRefund">> => run("pack.refund", input, o),
    /** Owner correction of a counter with a reason; never below zero. */
    operationAdjust: (input: Body<"operationAdjust">, o?: CommandOptions): Promise<Ok<"operationAdjust">> => run("operation.adjust", input, o),
    /** One-time staff invite link, valid 7 days. */
    staffInvite: (input: Body<"staffInvite">, o?: CommandOptions): Promise<Ok<"staffInvite">> => run("staff.invite", input, o),
    /** Queue a Broadcast; checked against quotas and quiet hours. */
    broadcastSend: (input: Body<"broadcastSend">, o?: CommandOptions): Promise<Ok<"broadcastSend">> => run("broadcast.send", input, o),
    /** Owner starts the 14-day Trial of the paid features, once per Business; returns the Business. */
    startTrial: (o?: CommandOptions): Promise<Ok<"startTrial">> => run("trial.start", undefined, o),
    /**
     * Owner creates Card imports from the rows of a CSV file (1–1000, all or none).
     * The response is the only place with the Claim links of the new rows.
     */
    cardImportCreate: (input: Body<"cardImportCreate">, o?: CommandOptions): Promise<Ok<"cardImportCreate">> => run("cardImport.create", input, o),
    /** Owner issues a new 90-day Claim link for a Card import; the earlier link stops working. */
    cardImportLink: (input: Body<"cardImportLink">, o?: CommandOptions): Promise<Ok<"cardImportLink">> => run("cardImport.link", input, o),
    /**
     * Owner issues a Code batch of 1-480 Bag codes, 1 unit of the counter each. Always give `idempotencyKey`
     * and reuse it on retries: a replay answers the same batch with new codes instead of the unused ones. The
     * response is the only place with the links of the codes.
     */
    codeBatchCreate: (input: Body<"codeBatchCreate">, o?: CommandOptions): Promise<Ok<"codeBatchCreate">> => run("codeBatch.create", input, o),
    /** Owner cancels a Code batch: its unused Bag codes stop working, the Stamps already given stay. */
    codeBatchCancel: (input: Body<"codeBatchCancel">, o?: CommandOptions): Promise<Ok<"codeBatchCancel">> => run("codeBatch.cancel", input, o),
    /**
     * Owner starts a Plan payment for a Plan offer of `/meta`; the response is
     * `pending` with `confirmationUrl`, the payment page of the provider.
     */
    createPlanPayment: (input: Body<"createPlanPayment">, o?: CommandOptions): Promise<Ok<"createPlanPayment">> =>
      run("planPayment.create", input, o),
  };
}
