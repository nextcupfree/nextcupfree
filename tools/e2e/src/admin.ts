// Admin app steps shared by several specs. Locators use the app's English texts.
import { type Page, expect } from "@playwright/test";

/** Opens the Register page and waits for the live Scan feed. */
export async function openRegister(page: Page, registerId: string): Promise<void> {
  await page.goto(`/registers/${registerId}`);
  await expect(page.getByText("Live", { exact: true })).toBeVisible();
}

/** Opens the Customer panel of the guest with `marker` from the Scan feed. */
export async function openCustomer(page: Page, marker: string): Promise<void> {
  await page.getByRole("button", { name: `Open the card of ${marker}` }).click();
  await expect(customerPanel(page, marker)).toBeVisible();
}

/** Presses "+<amount>" and waits for the confirmation. */
export async function accrue(page: Page, amount: number): Promise<void> {
  await page.getByRole("button", { name: `Add ${amount}`, exact: true }).click();
  await expect(page.getByText(amount === 1 ? "1 stamp added" : `${amount} stamps added`)).toBeVisible();
}

/** The Stamps bar in the Customer panel, named "<filled> of <slots> stamps". */
export function customerStamps(page: Page, marker: string, filled: number, slots = 6) {
  return customerPanel(page, marker).getByRole("progressbar", { name: `${filled} of ${slots} stamps` });
}

export function redeemButton(page: Page, reward: string) {
  return page.getByRole("button", { name: `Redeem “${reward}”` });
}

/** The "Check your email" state after sign-up, sign-in or an invite. */
export async function expectCheckEmail(page: Page): Promise<void> {
  await expect(page.getByRole("status").getByText("Check your email")).toBeVisible();
}

/** The Customer panel of the guest with `marker` on the Register page. */
export function customerPanel(page: Page, marker: string) {
  return page.getByRole("region", { name: `Customer ${marker}` });
}

/** Accrues the welcome-Stamp card (1) up to the Reward cost of the seeded Program (6): +3, +2. */
export async function accrueToReward(page: Page, marker: string): Promise<void> {
  await accrue(page, 3);
  await expect(customerStamps(page, marker, 4)).toBeVisible();
  await accrue(page, 2);
  await expect(customerStamps(page, marker, 6)).toBeVisible();
}

/** Customer id of the open Customer panel (`?customer=` of the Register page). */
export function openCustomerId(page: Page): string {
  const id = new URL(page.url()).searchParams.get("customer");
  if (!id) throw new Error("no Customer panel is open");
  return id;
}
