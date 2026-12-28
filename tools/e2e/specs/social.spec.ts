// Social sign-in (docs/roadmap.md, stages 7 and 8) against the mock's simulated providers.
import { accrue, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test, testEmail } from "../src/fixtures.ts";
import { scan, stamps } from "../src/guest.ts";
import { signInAtProvider } from "../src/social.ts";
import { adminUrl } from "../src/urls.ts";

test("a guest links Telegram on the card and restores the card with it on a new phone", { tag: "@mock-only" }, async ({ mock, staff, guest, newGuest }) => {
  const { business, registerId, registerCode } = await mock.seedOwner(staff);
  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);
  await openCustomer(staff, marker);
  await accrue(staff, 3);
  await expect(stamps(guest, 4)).toBeVisible();

  // «Link an account» at the bottom of the card.
  const link = guest.getByRole("group", { name: "Link an account" });
  await link.getByRole("button", { name: "Telegram" }).click();
  await signInAtProvider(guest, "tg-guest");
  await guest.waitForURL(`**/cards/${business.businessId}`);
  await expect(guest.getByText("Account linked: Telegram").first()).toBeVisible();
  await expect(stamps(guest, 4)).toBeVisible();

  // A new phone with no cookie restores the card from My cards.
  const phone = await newGuest();
  await phone.goto("/");
  await phone.getByRole("group", { name: "Restore cards with" }).getByRole("button", { name: "Telegram" }).click();
  await signInAtProvider(phone, "tg-guest");
  await expect(phone.getByText("Your cards are restored.")).toBeVisible();
  await phone.goto(`/cards/${business.businessId}`);
  await expect(stamps(phone, 4)).toBeVisible();
  await expect(phone.locator(".ncf-card-page__marker .ncf-guest-marker")).toHaveText(marker);
});

test("an Owner links Yandex ID, signs out and signs in with it", { tag: "@mock-only" }, async ({ mock, staff }) => {
  await mock.seedOwner(staff);
  await staff.goto("/account");
  await staff.getByRole("group", { name: "Link an account" }).getByRole("button", { name: "Yandex ID" }).click();
  await signInAtProvider(staff, "ya-owner");
  await staff.waitForURL("**/account");
  await expect(staff.getByText("Account linked: Yandex ID")).toBeVisible();

  await staff.getByRole("button", { name: "Sign out" }).click();
  await staff.waitForURL("**/sign-in");
  await staff.getByRole("group", { name: "Sign in with" }).getByRole("button", { name: "Yandex ID" }).click();
  await signInAtProvider(staff, "ya-owner");
  await expect(staff).not.toHaveURL(/\/(sign-in|social\/)/);
  await staff.goto("/account");
  await expect(staff.getByText("Account linked: Yandex ID")).toBeVisible();
});

test("a Business signs up through Yandex ID with the provider's email", { tag: "@mock-only" }, async ({ staff }) => {
  await staff.goto("/sign-up");
  await staff.getByLabel("Business name").fill("Yandex Coffee");
  await staff.getByRole("group", { name: "Sign up with" }).getByRole("button", { name: "Yandex ID" }).click();
  await signInAtProvider(staff, "ya-new-owner", testEmail("ya-owner"));
  await staff.waitForURL("**/quick-start");
});

test("a Business signs up through Telegram and confirms the typed email", { tag: "@mock-only" }, async ({ mock, staff }) => {
  const email = testEmail("tg-owner");
  await staff.goto("/sign-up");
  await staff.getByLabel("Business name").fill("Telegram Coffee");
  await staff.getByLabel("Owner's email").fill(email);
  await staff.getByRole("group", { name: "Sign up with" }).getByRole("button", { name: "Telegram" }).click();
  await signInAtProvider(staff, "tg-new-owner");
  await expect(staff.getByText(/we sent a sign-up link/)).toBeVisible();

  await staff.goto(`/sign-in?token=${await mock.emailToken(email, "sign-up")}`);
  await staff.waitForURL("**/quick-start");
  await staff.goto("/account");
  await expect(staff.getByText("Account linked: Telegram")).toBeVisible();
});

test("a Business signs up through Apple, back through the server's form return", { tag: "@mock-only" }, async ({ staff }) => {
  await staff.goto("/sign-up");
  await staff.getByLabel("Business name").fill("Apple Coffee");
  await staff.getByRole("group", { name: "Sign up with" }).getByRole("button", { name: "Apple" }).click();
  await signInAtProvider(staff, "apple-new-owner", testEmail("apple-owner"));
  await staff.waitForURL("**/quick-start");
  await staff.goto("/account");
  await expect(staff.getByText("Account linked: Apple")).toBeVisible();
});

test("a guest links Google on the card and restores the card with it on a new phone", { tag: "@mock-only" }, async ({ mock, staff, guest, newGuest }) => {
  const { business, registerId, registerCode } = await mock.seedOwner(staff);
  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);
  await openCustomer(staff, marker);
  await accrue(staff, 2);
  await expect(stamps(guest, 3)).toBeVisible();

  await guest.getByRole("group", { name: "Link an account" }).getByRole("button", { name: "Google" }).click();
  await signInAtProvider(guest, "g-guest");
  await guest.waitForURL(`**/cards/${business.businessId}`);
  await expect(guest.getByText("Account linked: Google").first()).toBeVisible();

  const phone = await newGuest();
  await phone.goto("/");
  await phone.getByRole("group", { name: "Restore cards with" }).getByRole("button", { name: "Google" }).click();
  await signInAtProvider(phone, "g-guest");
  await expect(phone.getByText("Your cards are restored.")).toBeVisible();
  await phone.goto(`/cards/${business.businessId}`);
  await expect(stamps(phone, 3)).toBeVisible();
});

test("the admin orders providers by the interface language", { tag: "@mock-only" }, async ({ staff, browser }) => {
  const names = (page: typeof staff, group: string) => page.getByRole("group", { name: group }).locator(".ncf-social__name");
  await staff.goto("/sign-in");
  await expect(names(staff, "Sign in with")).toHaveText(["Google", "Apple", "Telegram", "Yandex ID", "VK ID"]);

  const ru = await browser.newContext({ locale: "ru-RU", baseURL: adminUrl });
  const page = await ru.newPage();
  await page.goto("/sign-in");
  await expect(names(page, "Войти через")).toHaveText(["Яндекс ID", "VK ID", "Telegram", "Google", "Apple"]);
  await ru.close();
});
