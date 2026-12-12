// Guest app steps shared by several specs. Locators use the app's English texts.
import { type Locator, type Page, expect } from "@playwright/test";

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

/** Opens the window with the guest's name and birthday; the button says "My details" once something is stored. */
export async function openDetails(page: Page, button: "Add your name" | "My details"): Promise<Locator> {
  await page.getByRole("button", { name: button }).click();
  const dialog = page.getByRole("dialog", { name: "My details" });
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Picks the day and month in the open window and gives the consent to keep them. */
export async function pickBirthday(dialog: Locator, date: { month: number; day: number }): Promise<void> {
  await dialog.getByLabel("Month", { exact: true }).selectOption(String(date.month));
  await dialog.getByLabel("Day", { exact: true }).selectOption(String(date.day));
  await dialog.getByRole("checkbox", { name: /my birthday/ }).check();
}

export { tapLinks, tapNewestNotification } from "./notifications.ts";
