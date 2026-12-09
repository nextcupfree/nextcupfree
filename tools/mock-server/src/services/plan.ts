// The Trial (docs/protocol.md, «Тариф и пробный период»): the Owner starts it once per Business.
import type { App } from "../app.ts";
import { startTrialPlan, trialOf } from "../models/plan.ts";
import { Failure } from "../platform/errors.ts";
import { logger } from "../platform/log.ts";
import type { S } from "../store/store.ts";
import type { StaffCaller } from "./access.ts";
import { business as view } from "./views.ts";

const log = logger("plan");

/** `trial.start`: only while the Trial is `available`; `used` or `paidPlan` otherwise. */
export function startTrial(app: App, caller: StaffCaller): S["Business"] {
  const now = app.clock.now();
  const b = caller.business;
  const { status } = trialOf(b, now);
  if (status !== "available") {
    const reason = status === "unavailable" ? "paidPlan" : "used";
    log.debug("trial refused", { businessId: b.id, status, reason });
    throw new Failure("VALIDATION_FAILED", "the Trial is not available", { field: "trial", reason });
  }
  Object.assign(b, startTrialPlan(now));
  log.info("trial started", { businessId: b.id, endsAt: app.clock.iso(b.trialEndsAt) });
  return view(b, caller.viewer, now);
}
