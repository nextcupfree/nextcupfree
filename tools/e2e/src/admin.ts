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
  await expect(page.getByRole("heading", { name: `Customer ${marker}` })).toBeVisible();
}

/** Presses "+<amount>" and waits for the confirmation. */
export async function accrue(page: Page, amount: number): Promise<void> {
  await page.getByRole("button", { name: `Add ${amount}`, exact: true }).click();
  await expect(page.getByText(amount === 1 ? "1 stamp added" : `${amount} stamps added`)).toBeVisible();
}

/** The Customer's Stamps bar, named "<filled> of <slots> stamps". */
export function customerStamps(page: Page, filled: number, slots = 6) {
  return page.getByRole("progressbar", { name: `${filled} of ${slots} stamps` });
}

export function redeemButton(page: Page, reward: string) {
  return page.getByRole("button", { name: `Redeem “${reward}”` });
}
