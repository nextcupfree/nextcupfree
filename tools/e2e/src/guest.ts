// Guest app steps shared by several specs. Locators use the app's English texts.
import { type Page, expect } from "@playwright/test";

/** Opens the Register code link; returns the Business id and the Guest marker shown on the card. */
export async function scan(page: Page, registerCode: string): Promise<{ businessId: string; marker: string }> {
  await page.goto(`/q/${registerCode}`);
  await page.waitForURL(/\/cards\/[^/?]+/);
  const businessId = new URL(page.url()).pathname.split("/")[2] ?? "";
  const marker = (await page.locator(".ncf-card-page__marker .ncf-guest-marker").textContent())?.trim() ?? "";
  expect(marker, "the card shows a Guest marker").not.toBe("");
  return { businessId, marker };
}

/** The Stamps picture of the card, named "<filled> of <slots> stamps". */
export function stamps(page: Page, filled: number, slots = 6) {
  return page.getByRole("img", { name: `${filled} of ${slots} stamps` });
}

/** Marketing consent checkbox + the button; notification permission is pre-granted, push is stubbed. */
export async function turnOnNotifications(page: Page): Promise<void> {
  await page.getByRole("checkbox", { name: /offers and news/ }).check();
  await page.getByRole("button", { name: /^(I agree|Turn on notifications)$/ }).click();
  await expect(page.getByText("🔔 Notifications on")).toBeVisible();
}

/** Tap links of `/_dev/push` (proxied to the mock), newest first. */
export async function tapLinks(page: Page): Promise<string[]> {
  await page.goto("/_dev/push");
  return page.getByRole("link", { name: "Tap" }).evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href));
}

/**
 * "Taps" the newest notification the way a person does in the manual check: the Tap link of `/_dev/push`.
 * `lands` is where the tap must lead (a Redemption by default).
 */
export async function tapNewestNotification(page: Page, lands: RegExp = /\/redemptions\//): Promise<void> {
  await page.goto("/_dev/push");
  await page.getByRole("link", { name: "Tap" }).first().click();
  await page.waitForURL(lands);
}
