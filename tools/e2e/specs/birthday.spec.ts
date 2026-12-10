// Birthday (docs/protocol.md, «День рождения»): the Owner turns the gift on; the guest sets day and month
// with consent; at the window start the guest gets a greeting; the cashier sees 🎂 (never the date) and
// the accrual gives the gift once; the guest can delete the date.
import { accrue, customerPanel, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan, stamps, turnOnNotifications } from "../src/guest.ts";

const day = 86400;

/** Moscow local parts of `at`. */
function moscow(at: Date): { seconds: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Moscow",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { seconds: part("hour") * 3600 + part("minute") * 60 + part("second"), month: part("month"), day: part("day") };
}

test("the guest sets a birthday, gets a greeting and the gift with a purchase", async ({ mock, staff, guest }) => {
  // Noon in Moscow (the Location has no time zone): the greeting is not held by quiet hours.
  const { now } = await mock.sdk.testSupport.setClock(0);
  const noon = (12 * 3600 - moscow(new Date(now)).seconds + day) % day;
  const { now: start } = await mock.sdk.testSupport.setClock(noon);

  const { business, registerId, registerCode } = await mock.seedOwner(staff, { plan: { features: ["birthday"] } });
  await staff.goto(`/programs/${business.programId}`);
  await staff.getByRole("switch", { name: "Birthday gift" }).click();
  await staff.getByLabel("Days before and after the birthday").fill("7");
  await staff.getByLabel("Gift amount").fill("2");
  await expect(staff.getByRole("switch", { name: "Send a greeting" })).toBeChecked();
  await staff.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();

  // The birthday is 40 days ahead: the gift window starts in 33 days, more than 30 after the date is set.
  const birthday = moscow(new Date(Date.parse(start) + 40 * day * 1000));
  const { marker } = await scan(guest, registerCode);
  await turnOnNotifications(guest);
  const block = guest.getByRole("region", { name: "Birthday" });
  await expect(block.getByText("Tell us your birthday: a gift of +2 stamps")).toBeVisible();
  await block.getByLabel("Month", { exact: true }).selectOption(String(birthday.month));
  await block.getByLabel("Day", { exact: true }).selectOption(String(birthday.day));
  await block.getByRole("checkbox").check();
  await block.getByRole("button", { name: "Save" }).click();
  await expect(block.getByText(/^Your birthday: /)).toBeVisible();
  await expect(block.getByText(/^Gift from .+ with a purchase$/)).toBeVisible();

  // The window starts: the greeting goes out.
  await mock.sdk.testSupport.setClock(noon + 33 * day);
  await expect.poll(async () => (await mock.notifications()).filter((n) => n.payload.kind === "reminder.birthday").length).toBe(1);

  // A new visit in the window: the cashier sees 🎂 and the accrual gives the gift once.
  // The staff session of a month ago has expired: sign in again.
  await staff.context().clearCookies();
  await mock.signInStaff(staff.context(), business.businessId, "owner");
  await openRegister(staff, registerId);
  await scan(guest, registerCode);
  await openCustomer(staff, marker);
  const panel = customerPanel(staff, marker);
  await expect(panel.getByText("🎂 Birthday: gift with this purchase")).toBeVisible();
  await accrue(staff, 1);
  await expect(staff.getByText("+2 birthday gift")).toBeVisible();
  await expect(panel.getByText("🎂 Birthday gift received")).toBeVisible();
  // Welcome 1 + 1 + the gift 2.
  await expect(stamps(guest, 4)).toBeVisible();
  await expect(guest.getByText("Gift received")).toBeVisible();

  // The guest deletes the date: the block invites again.
  await guest.getByRole("button", { name: "Delete the date" }).click();
  await guest.getByRole("button", { name: "Yes, delete" }).click();
  await expect(guest.getByText("Tell us your birthday: a gift of +2 stamps")).toBeVisible();
});
