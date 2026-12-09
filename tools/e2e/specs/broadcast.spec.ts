// Broadcasts (docs/protocol.md, «Рассылки»): the Owner sends one to every customer, the guest gets it and taps it.
import { expect, test } from "../src/fixtures.ts";
import { scan, tapNewestNotification, turnOnNotifications } from "../src/guest.ts";

/** Seconds since local midnight of `at` in Moscow. */
function moscowSeconds(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return part("hour") * 3600 + part("minute") * 60 + part("second");
}

test("the Owner sends a broadcast and the guest taps it to open the card", async ({ mock, staff, guest }) => {
  // Outside quiet hours: noon in Moscow (the guest's Location has no time zone).
  const { now } = await mock.sdk.testSupport.setClock(0);
  await mock.sdk.testSupport.setClock((12 * 3600 - moscowSeconds(new Date(now)) + 86400) % 86400);

  // Broadcasts are a paid feature (docs/protocol.md, «Тариф и пробный период»).
  const { business, registerCode } = await mock.seedOwner(staff, { plan: { features: ["broadcasts"] } });
  const { businessId } = await scan(guest, registerCode);
  expect(businessId).toBe(business.businessId);
  await turnOnNotifications(guest);

  await staff.goto("/broadcasts");
  await staff.getByRole("link", { name: "New broadcast" }).click();
  await staff.getByLabel("Title").fill("New menu");
  await staff.getByLabel("Text").fill("Try our cocoa");
  await expect(staff.getByLabel("Segment")).toHaveValue("all");
  await staff.getByRole("button", { name: "Save draft" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();

  await staff.getByRole("button", { name: "Send" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Send" }).click();
  await expect(staff.getByText("Queued for 1 customer.")).toBeVisible();

  await expect.poll(async () => (await mock.notifications()).filter((n) => n.payload.kind === "broadcast").length).toBe(1);
  await staff.getByRole("link", { name: "All broadcasts" }).click();
  await expect(async () => {
    await staff.getByRole("button", { name: "Reload" }).click();
    await expect(staff.getByRole("link", { name: /New menu.*Sent.*1 of 1 delivered/ })).toBeVisible({ timeout: 1000 });
  }).toPass();

  await tapNewestNotification(guest, new RegExp(`/cards/${businessId}`));
  await expect(guest.getByText("🔔 Notifications on")).toBeVisible();
});
