// Expiry of balances (docs/protocol.md, «Баллы, чеки и сгорание»): an `expiry` Operation at
// `expiresAt`, written lazily by every command on the balance and by a sweep every second.
import type { App } from "../app.ts";
import { expiresAt } from "../models/expiry.ts";
import { logger } from "../platform/log.ts";
import type { CustomerRec } from "../store/store.ts";
import { applyOperation, balanceOf } from "./customers.ts";

const log = logger("expiry");
const sweepMs = 1000;

/** Expires one balance when its time has come; returns whether it did. */
export function expireBalanceIfDue(app: App, customer: CustomerRec, programId: string, counter: string, source: "lazy" | "sweep" = "lazy"): boolean {
  const config = app.store.programs.get(programId)?.counters[counter];
  if (!config) return false;
  const balance = balanceOf(customer, programId, counter);
  const at = expiresAt(config, balance, customer.balanceChangedAt[programId]?.[counter]);
  if (at === undefined || app.clock.now() < at) return false;
  applyOperation(app, { businessId: customer.businessId, customerId: customer.id, programId, counter, kind: "expiry", amount: -balance }, at);
  log.debug("balance expired", { customerId: customer.id, programId, counter, amount: balance, expiresAt: new Date(at).toISOString(), source });
  return true;
}

/** Expires every due balance; returns how many expired. */
export function sweepExpiries(app: App): number {
  let expired = 0;
  for (const customer of app.store.customers.values()) {
    for (const [programId, counters] of Object.entries(customer.balances)) {
      for (const counter of Object.keys(counters)) if (expireBalanceIfDue(app, customer, programId, counter, "sweep")) expired++;
    }
  }
  if (expired > 0) log.debug("sweep", { expired });
  return expired;
}

export function startExpirySweeper(app: App): () => void {
  log.info("expiry sweeper started", { intervalMs: sweepMs });
  const timer = setInterval(() => sweepExpiries(app), sweepMs);
  // A browser timer is a number without `unref`.
  timer.unref?.();
  return () => clearInterval(timer);
}
