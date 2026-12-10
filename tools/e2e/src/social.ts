// The mock's simulated provider page (`/_dev/social/<provider>`), standing in for Telegram, Yandex ID and VK ID.
import { expect, type Page } from "@playwright/test";

/** Signs in at the simulated provider as `subject` (one subject = one provider account) and returns to the app. */
export async function signInAtProvider(page: Page, subject: string, email?: string): Promise<void> {
  await expect(page.getByRole("heading", { name: /^Имитация входа/ })).toBeVisible();
  await page.getByLabel("Идентификатор кабинета").fill(subject);
  if (email !== undefined) await page.getByLabel("Email у провайдера").fill(email);
  await page.getByRole("button", { name: "Войти" }).click();
}
