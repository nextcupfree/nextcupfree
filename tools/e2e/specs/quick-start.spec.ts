// Quick start: from sign-up through a Program template to the test Scan and the first Accrual.
import { expectCheckEmail } from "../src/admin.ts";
import { expect, test, testEmail } from "../src/fixtures.ts";
import { scan, stamps } from "../src/guest.ts";

test("a new Owner gets from sign-up to the first Accrual in the Quick start", async ({ mock, staff, guest }) => {
  const email = testEmail("quick-start");
  await staff.goto("/sign-up");
  await staff.getByLabel("Owner's email").fill(email);
  await staff.getByLabel("Business name").fill("Corner Bakery");
  await staff.getByRole("button", { name: "Sign up" }).click();
  await expectCheckEmail(staff);
  await staff.goto(`/sign-in?token=${await mock.emailToken(email, "sign-up")}`);
  await staff.waitForURL("**/quick-start");

  await staff.getByRole("button", { name: /^Bakery/ }).click();
  await expect(staff.getByLabel("Location name")).toHaveValue("Corner Bakery");
  await expect(staff.getByLabel("Reward", { exact: true })).toHaveValue("Free croissant");
  await staff.getByRole("button", { name: "Create" }).click();
  await expect(staff.getByRole("img", { name: "QR code of the register “Register 1”" })).toBeVisible();

  // Progress comes from the data: a reload comes back to the same step.
  await staff.reload();
  const link = staff.getByRole("link", { name: "Open the card on this device" });
  const code = (await link.getAttribute("href"))?.split("/q/")[1] ?? "";
  expect(code).not.toBe("");
  // The feed is open before the Scan, so it arrives as a live event.
  await expect(staff.getByText("Waiting for the scan…")).toBeVisible();

  const { marker } = await scan(guest, code);
  await expect(stamps(guest, 1, 8)).toBeVisible();
  await expect(staff.getByText(marker)).toBeVisible();
  await staff.getByRole("button", { name: "Add 1", exact: true }).click();
  await expect(staff.getByText("Done: the first accrual is made")).toBeVisible();
  await expect(stamps(guest, 2, 8)).toBeVisible();

  await staff.getByRole("link", { name: "Print the code" }).click();
  await staff.waitForURL(/\/registers\/[^/]+\/print$/);
  await staff.goto("/setup");
  await expect(staff.getByRole("form", { name: "Add location" })).toBeVisible();
  await expect(staff.getByRole("link", { name: "Open the quick start" })).toHaveCount(0);
});
