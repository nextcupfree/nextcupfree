// Kazakh and Uzbek dates and numbers in a real Chromium. It has no data for either language («2026 M03 7»,
// «Sat», «12,345.6»), while Node, where the unit tests run, knows both.
import type { Page } from "@playwright/test";
import { expect, test } from "../src/fixtures.ts";
import { sdkOver } from "../src/request-fetch.ts";
import { adminUrl, guestUrl, onMock } from "../src/urls.ts";

const pointsProgram = {
  mechanic: "points",
  counters: { points: { carryOver: true, earn: { basisPoints: 500 }, spend: { maxPercent: 30 }, expireAfterDays: 90 } },
  rewards: [],
};

const kkShortMonth = "(қаң|ақп|нау|сәу|мам|мау|шіл|там|қыр|қаз|қар|жел)";
const uzMonth = "(yanvar|fevral|mart|aprel|may|iyun|iyul|avgust|sentabr|oktabr|noyabr|dekabr)";

/** The page shows none of Chromium's substitutes: «M03», «-5 min», «Sat», «12,345». */
async function expectNoFallbacks(page: Page): Promise<void> {
  const text = await page.locator("body").innerText();
  expect(text).not.toMatch(/\bM(0[1-9]|1[0-2])\b/);
  expect(text).not.toMatch(/-\d+ min\b|this minute/);
  expect(text).not.toMatch(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/);
  expect(text).not.toMatch(/\d,\d{3}/);
}

test("the guest reads the balance and its expiry in Uzbek, the Owner reads the admin in Kazakh", async ({ mock, staff, browser }) => {
  const { business, registerId, registerCode } = await mock.seedOwner(staff, { program: pointsProgram });

  const device = await browser.newContext({ locale: "uz-UZ", baseURL: guestUrl });
  const guest = await device.newPage();
  await guest.goto(`/q/${registerCode}`);
  await guest.waitForURL(/\/cards\/[^/?]+/);

  // The Register page in Kazakh: the Scan is "this minute".
  await staff.goto("/setup");
  await staff.evaluate(() => localStorage.setItem("ncf.admin.locale", "kk"));
  await staff.goto(`/registers/${registerId}`);
  await expect(staff.getByText("Эфирде", { exact: true })).toBeVisible();
  await expect(staff.getByText("осы минут", { exact: true })).toBeVisible();
  await expectNoFallbacks(staff);

  const owner = sdkOver(staff.context().request, adminUrl, "app");
  const { items } = await owner.entities.list("customer");
  const customerId = items[0]?.id ?? "";
  await owner.commands.operationAdjust({ customerId, programId: business.programId, counter: "points", amount: 12_345, reason: "e2e" });

  await guest.reload();
  await expect(guest.getByText(/^12\s345 ball$/)).toBeVisible();
  await expect(guest.getByText(new RegExp(`^\\d{1,2}-${uzMonth} kuni muddati tugaydi$`))).toBeVisible();
  await expectNoFallbacks(guest);

  await staff.goto("/operations");
  const log = staff.getByRole("table");
  await expect(log.getByText(/^\+12\s345$/)).toBeVisible();
  await expect(log.getByText(new RegExp(`^\\d{4} ж\\. \\d{2} ${kkShortMonth}\\., \\d{2}:\\d{2}$`)).first()).toBeVisible();
  await expectNoFallbacks(staff);

  await staff.goto("/reports");
  await expect(staff.getByRole("region", { name: "Қарбалас күндер" }).getByRole("rowheader", { name: "дүйсенбі" })).toHaveCount(1);
  await expectNoFallbacks(staff);

  await staff.goto("/plan");
  await expect(staff.getByRole("heading", { level: 1 })).toBeVisible();
  // The offers and their prices are the server's own; the mock's year costs 9 900 ₽.
  if (onMock) await expect(staff.getByRole("button", { name: /9\s900\s₽/ })).toBeVisible();
  await expectNoFallbacks(staff);

  await device.close();
});
