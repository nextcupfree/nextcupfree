// The mock's simulated provider page (`/_dev/social/<provider>`), standing in for the real providers.
import { expect, type Page } from "@playwright/test";

/**
 * Signs in at the simulated provider as `subject` (one subject = one provider account) and returns to the app.
 * Apple answers with a form: its page then posts to the server's return hop, which sends the browser on.
 */
export async function signInAtProvider(page: Page, subject: string, email?: string): Promise<void> {
  const heading = page.getByRole("heading", { name: /^Имитация входа/ });
  await expect(heading).toBeVisible();
  const byForm = (await heading.textContent())?.includes("Apple") ?? false;
  await page.getByLabel("Идентификатор кабинета").fill(subject);
  if (email !== undefined) await page.getByLabel("Email у провайдера").fill(email);
  await page.getByRole("button", { name: "Войти" }).click();
  if (byForm) await page.getByRole("button", { name: "Вернуться в приложение" }).click();
}
