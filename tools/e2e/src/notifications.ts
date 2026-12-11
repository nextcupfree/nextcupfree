// "Tapping" a notification without a push service, on any target server: the notifications the
// server recorded (`/_test/notifications`, newest first) are opened at the URL the guest app's
// service worker opens on a tap (`clickUrl`), so the route is exactly the one a phone would take.
import { type Page, expect } from "@playwright/test";
import { clickUrl } from "../../../apps/client/src/sw/notifications.ts";
import { sdkOver } from "./request-fetch.ts";
import { guestUrl } from "./urls.ts";

/** Where tapping each recorded notification leads, newest first (absolute guest app URLs or https links). */
export async function tapLinks(page: Page, customerId?: string): Promise<string[]> {
  const sdk = sdkOver(page.context().request, guestUrl, "app");
  const { items } = await sdk.testSupport.notifications(customerId ? { customerId } : {});
  return items.map((item) => new URL(clickUrl(item.payload, guestUrl), guestUrl).href);
}

/**
 * "Taps" the newest notification the way a person does: opens where the service worker would.
 * `lands` is where the tap must lead (a Redemption by default).
 */
export async function tapNewestNotification(page: Page, lands: RegExp = /\/redemptions\//): Promise<void> {
  const [newest] = await tapLinks(page);
  expect(newest, "a notification was recorded").toBeDefined();
  await page.goto(newest ?? "");
  await page.waitForURL(lands);
}
