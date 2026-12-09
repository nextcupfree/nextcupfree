// Counts behind the broadcast quotas (docs/protocol.md, «Квоты»): the yearly quota counts
// Broadcast recipients, the weekly limit counts Broadcast recipients and Reminders.
import type { App } from "../app.ts";

/** Recipients of non-cancelled broadcasts a Customer got since `since`. */
export function broadcastsSince(app: App, customerId: string, since: number): number {
  let n = 0;
  for (const r of app.store.broadcastRecipients.values()) {
    if (r.customerId === customerId && r.state !== "cancelled" && r.queuedAt > since) n++;
  }
  return n;
}

/** Reminders (not skipped) queued for a Customer since `since`. */
export function remindersSince(app: App, customerId: string, since: number): number {
  let n = 0;
  for (const r of app.store.reminders.values()) {
    if (r.customerId === customerId && r.state !== "skipped" && r.queuedAt > since) n++;
  }
  return n;
}

/** What `broadcasts.perCustomerPerWeek` counts: Broadcast recipients and Reminders. */
export function weeklyNotifications(app: App, customerId: string, since: number): number {
  return broadcastsSince(app, customerId, since) + remindersSince(app, customerId, since);
}
