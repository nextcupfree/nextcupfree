import type { Context } from "./context.ts";
import type { Body, Ok } from "./types.ts";

/** Business commands (`POST /commands/<name>`), staff only. */
export function commands({ t }: Context) {
  const run = <R>(name: string, body: unknown): Promise<R> => t.request("POST", `/commands/${name}`, { body });
  return {
    /**
     * Accrue units to a Customer. Limits are checked in protocol order:
     * maxPerOperation, carryOver, cooldownMinutes, maxPerDay; a rejected
     * accrual is LIMIT_EXCEEDED with `limit` and `allowed`, never truncated.
     */
    accrualCreate: (input: Body<"accrualCreate">): Promise<Ok<"accrualCreate">> => run("accrual.create", input),
    /** Ask the guest to confirm a Redemption; needs a push-ready Customer. One pending redemption at a time. */
    redemptionRequest: (input: Body<"redemptionRequest">): Promise<Ok<"redemptionRequest">> => run("redemption.request", input),
    redemptionResend: (input: Body<"redemptionResend">): Promise<Ok<"redemptionResend">> => run("redemption.resend", input),
    redemptionCancel: (input: Body<"redemptionCancel">): Promise<Ok<"redemptionCancel">> => run("redemption.cancel", input),
    /** Owner correction of a counter with a reason; never below zero. */
    operationAdjust: (input: Body<"operationAdjust">): Promise<Ok<"operationAdjust">> => run("operation.adjust", input),
    /** One-time staff invite link, valid 7 days. */
    staffInvite: (input: Body<"staffInvite">): Promise<Ok<"staffInvite">> => run("staff.invite", input),
    /** Queue a Broadcast; checked against quotas and quiet hours. */
    broadcastSend: (input: Body<"broadcastSend">): Promise<Ok<"broadcastSend">> => run("broadcast.send", input),
  };
}
