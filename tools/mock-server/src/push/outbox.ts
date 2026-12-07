// Simulated Web Push: notifications are recorded, never delivered.
import type { App } from "../app.ts";
import { newId } from "../platform/ids.ts";
import { logger } from "../platform/log.ts";
import type { S } from "../store/store.ts";

const log = logger("push");

export function recordNotification(app: App, customerId: string, payload: S["NotificationPayload"]): void {
  app.store.notifications.unshift({ id: newId("ntf"), customerId, payload, sentAt: app.clock.now() });
  log.info("notification recorded", { kind: payload.kind, customerId, redemptionId: payload.redemptionId });
}
