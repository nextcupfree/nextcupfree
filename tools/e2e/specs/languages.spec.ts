// Languages (docs/protocol.md «Языки»): the guest app follows the browser and the guest's own choice; the admin
// saves the language as the Staff member's own locale, opens in it on a new device, and server emails follow it.
import { expectCheckEmail } from "../src/admin.ts";
import { expect, test, testEmail } from "../src/fixtures.ts";
import { scan, stamps } from "../src/guest.ts";
import { adminUrl, guestUrl, onMock } from "../src/urls.ts";

test("the guest switches to German, and an Uzbek browser opens the app in Uzbek", async ({ mock, guest, browser }) => {
  const business = await mock.seedBusiness();
  await scan(guest, business.locations[0]?.registerCode ?? "");
  await expect(stamps(guest, 1)).toBeVisible();

  await guest.getByRole("combobox", { name: "Language" }).selectOption("de");
  await expect(guest.getByRole("img", { name: "1 von 6 Stempeln" })).toBeVisible();
  await guest.getByRole("link", { name: "Einstellungen" }).click();
  await expect(guest.getByRole("heading", { name: "Einstellungen", level: 1 })).toBeVisible();
  await guest.goto("/privacy");
  await expect(guest.getByRole("heading", { name: "Was wir speichern" })).toBeVisible();
  await guest.reload();
  await expect(guest.getByRole("heading", { name: "Was wir speichern" })).toBeVisible();

  const uzbek = await browser.newContext({ locale: "uz-UZ", baseURL: guestUrl });
  const page = await uzbek.newPage();
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Mening kartalarim" })).toBeVisible();
  await uzbek.close();
});

test("the Owner switches to Kazakh; a new device opens the admin in Kazakh and the sign-in email is Kazakh", async ({ mock, staff, browser }) => {
  const email = testEmail("kk-owner");
  await staff.goto("/sign-up");
  await staff.getByLabel("Owner's email").fill(email);
  await staff.getByLabel("Business name").fill("Tea House");
  await staff.getByRole("button", { name: "Sign up" }).click();
  await expectCheckEmail(staff);
  await staff.goto(`/sign-in?token=${await mock.emailToken(email, "sign-up")}`);
  await staff.waitForURL("**/quick-start");

  // The language on /account is saved as the Staff member's own locale.
  await staff.goto("/account");
  const saved = staff.waitForResponse((response) => response.request().method() === "PATCH" && /\/entities\/staff\//.test(response.url()));
  await staff.getByRole("main").getByRole("combobox", { name: "Language" }).selectOption("kk");
  expect((await saved).status()).toBe(200);
  await expect(staff.getByRole("link", { name: "Баптау", exact: true })).toBeVisible();

  // A new device with an English browser and no saved choice: the sign-in email and the admin are in Kazakh.
  const device = await browser.newContext({ locale: "en-US", baseURL: adminUrl });
  const page = await device.newPage();
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expectCheckEmail(page);
  await page.goto(`/sign-in?token=${await mock.emailToken(email, "sign-in")}`);
  await expect(page.getByRole("link", { name: "Баптау", exact: true })).toBeVisible();
  // The email's language is visible only on the mock's email page (`/_test/emails` has no subject);
  // other servers check their email texts in their own tests.
  if (onMock) {
    await page.goto("/_dev/emails");
    await expect(page.getByRole("cell", { name: "Кіру сілтемесі" })).toBeVisible();
  }
  await device.close();
});
