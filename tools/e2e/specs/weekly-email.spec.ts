// The Weekly email (docs/protocol.md «Письмо недели»): a week with a visit → an email on Monday → the
// unsubscribe page without signing in → no email the week after → the switch in Account turns it on again.
import { expectCheckEmail } from "../src/admin.ts";
import { expect, seededProgram, test, testEmail } from "../src/fixtures.ts";
import { scan } from "../src/guest.ts";
import { sdkOver } from "../src/request-fetch.ts";
import { adminUrl } from "../src/urls.ts";

const day = 86_400;
const moscowOffset = 3 * 3600;

/** Clock offset of 10:00 in Moscow on the Monday `weeks` after the current week; `now` in seconds. */
function mondayAt10(now: number, weeks: number): number {
  const today = Math.floor((now + moscowOffset) / day);
  // Day 0 of the epoch was a Thursday.
  const monday = today - ((today + 3) % 7) + weeks * 7;
  return monday * day - moscowOffset + 10 * 3600 - now;
}

test("the Owner gets the weekly email, unsubscribes without signing in and turns it on again", async ({ mock, staff, newStaff, guest }) => {
  const now = Math.floor(Date.parse((await mock.sdk.testSupport.setClock(0)).now) / 1000);
  const email = testEmail("weekly-owner");
  await staff.goto("/sign-up");
  await staff.getByLabel("Owner's email").fill(email);
  await staff.getByLabel("Business name").fill("Tea House");
  await staff.getByRole("button", { name: "Sign up" }).click();
  await expectCheckEmail(staff);
  await staff.goto(`/sign-in?token=${await mock.emailToken(email, "sign-up")}`);
  await staff.waitForURL("**/quick-start");
  const owner = sdkOver(staff.context().request, adminUrl, "app");
  const location = await owner.entities.create("location", { name: "Center" });
  const register = await owner.entities.create("register", { name: "Counter", locationId: location.id });
  await owner.entities.create("program", seededProgram);
  const { code } = register as { code: string };

  const weekly = async () => (await mock.sdk.testSupport.emails({ to: email })).items.filter((item) => item.kind === "weekly");
  await scan(guest, code);
  await mock.sdk.testSupport.setClock(mondayAt10(now, 1));
  await expect.poll(async () => (await weekly()).map((item) => item.weekly?.visits)).toEqual([1]);

  // The link of the email in a browser where nobody is signed in: opening it changes nothing.
  const phone = await newStaff();
  await phone.goto(`/unsubscribe?token=${encodeURIComponent(await mock.emailToken(email, "weekly"))}`);
  await expect(phone.getByRole("heading", { level: 1, name: "Unsubscribe from the weekly summary" })).toBeVisible();
  await staff.goto("/account");
  const toggle = staff.getByRole("switch", { name: "Weekly summary email" });
  await expect(toggle).toBeChecked();
  await phone.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(phone.getByText("Done. You will no longer get the weekly summary.")).toBeVisible();
  await staff.reload();
  await expect(toggle).not.toBeChecked();

  // A week with a visit, but no email.
  await scan(guest, code);
  await mock.sdk.testSupport.setClock(mondayAt10(now, 2));
  await staff.waitForTimeout(2500); // the server looks for due emails every second
  expect(await weekly()).toHaveLength(1);

  await toggle.click();
  await expect(toggle).toBeChecked();
  await scan(guest, code);
  await mock.sdk.testSupport.setClock(mondayAt10(now, 3));
  await expect.poll(async () => (await weekly()).length).toBe(2);
});

test("a broken unsubscribe link says so", async ({ staff }) => {
  await staff.goto("/unsubscribe?token=broken");
  await staff.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(staff.getByText(/This link does not work/)).toBeVisible();
});
