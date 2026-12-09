// Reminders (docs/protocol.md, «Напоминания»): the Owner turns "Reward is waiting" on, a day later the
// guest with a full card gets it and taps it.
import { accrueToReward, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan, tapNewestNotification, turnOnNotifications } from "../src/guest.ts";

const day = 86400;

/** Seconds since local midnight of `at` in Moscow. */
function moscowSeconds(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return part("hour") * 3600 + part("minute") * 60 + part("second");
}

test("the Owner turns a Reminder on and the guest taps it to open the card", async ({ mock, staff, guest }) => {
  // Outside quiet hours: noon in Moscow (the guest's Location has no time zone).
  const { now } = await mock.sdk.testSupport.setClock(0);
  const noon = (12 * 3600 - moscowSeconds(new Date(now)) + day) % day;
  await mock.sdk.testSupport.setClock(noon);

  // Reminders are a paid feature (docs/protocol.md, «Тариф и пробный период»).
  const { business, registerId, registerCode } = await mock.seedOwner(staff, { plan: { features: ["reminders"] } });
  await staff.goto(`/programs/${business.programId}`);
  await staff.getByRole("switch", { name: "Reward is waiting" }).click();
  const days = staff.getByLabel("“Reward is waiting” after, days");
  await days.fill("1");
  await staff.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();
  await staff.reload();
  await expect(staff.getByLabel("“Reward is waiting” after, days")).toHaveValue("1");

  await openRegister(staff, registerId);
  const { businessId, marker } = await scan(guest, registerCode);
  await turnOnNotifications(guest);
  await openCustomer(staff, marker);
  await accrueToReward(staff, marker);

  await mock.sdk.testSupport.setClock(noon + day);
  await expect.poll(async () => (await mock.notifications()).filter((n) => n.payload.kind === "reminder.rewardWaiting").length).toBe(1);
  const reminder = (await mock.notifications()).find((n) => n.payload.kind === "reminder.rewardWaiting");
  expect(reminder?.payload.body).toContain("Free coffee");

  await tapNewestNotification(guest, new RegExp(`/cards/${businessId}`));
  await expect(guest.getByText("🔔 Notifications on")).toBeVisible();

  await staff.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Statistics" }).click();
  await expect(staff.getByRole("region", { name: "Reminders in 30 days", exact: true }).getByText("1", { exact: true })).toBeVisible();
});
