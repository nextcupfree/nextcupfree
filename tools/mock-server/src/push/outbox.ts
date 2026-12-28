// Simulated Web Push: notifications are recorded, never delivered.
import type { App } from "../app.ts";
import { newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { NotificationRec, S } from "../store/store.ts";

const log = logger("push");

export function recordNotification(
  app: App,
  customerId: string,
  payload: S["NotificationPayload"],
  source: { businessId: string; broadcastId?: string },
): void {
  const rec: NotificationRec = { id: newId("ntf"), businessId: source.businessId, customerId, payload, sentAt: app.clock.now() };
  if (source.broadcastId !== undefined) rec.broadcastId = source.broadcastId;
  app.store.notifications.unshift(rec);
  log.info("notification recorded", { kind: payload.kind, customerId, redemptionId: payload.redemptionId });
  for (const listener of app.notificationListeners) listener(payload);
}
