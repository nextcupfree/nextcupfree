// Personal offers (docs/protocol.md «Персональные предложения»): a bonus with a deadline comes with a Broadcast or
// the win-back Reminder; the guest and the cashier see it, the next accrual adds it once, after the deadline it is gone.
import { accrue, customerPanel, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan, stamps, turnOnNotifications } from "../src/guest.ts";

const day = 86400;

/** Seconds since local midnight of `at` in Moscow. */
function moscowSeconds(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return part("hour") * 3600 + part("minute") * 60 + part("second");
}

test("a broadcast brings a bonus that the next accrual adds once", async ({ mock, staff, guest, newGuest }) => {
  // Outside quiet hours: noon in Moscow (the guest's Location has no time zone).
  const { now } = await mock.sdk.testSupport.setClock(0);
  const noon = (12 * 3600 - moscowSeconds(new Date(now)) + day) % day;
  await mock.sdk.testSupport.setClock(noon);
  const { registerId, registerCode } = await mock.seedOwner(staff, { plan: { features: ["broadcasts"] } });
  const { businessId, marker } = await scan(guest, registerCode);
  await turnOnNotifications(guest);
  // The second guest does not come before the deadline.
  const late = await newGuest();
  const { marker: lateMarker } = await scan(late, registerCode);
  await turnOnNotifications(late);

  await staff.goto("/broadcasts/new");
  await staff.getByLabel("Title").fill("We miss you");
  await staff.getByLabel("Text").fill("Drop by this week");
  await staff.getByRole("switch", { name: "Add a bonus" }).click();
  await staff.getByLabel("Bonus size").fill("2");
  await staff.getByLabel("Days to use it").fill("3");
  await expect(staff.getByText(/Bonus \+2 with your purchase\. Last day: /)).toBeVisible();
  await staff.getByRole("button", { name: "Save draft" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();
  await staff.getByRole("button", { name: "Send" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Send" }).click();
  await expect(staff.getByText("Queued for 2 customers.")).toBeVisible();
  await expect(staff.getByText(/Bonus \+2 with a purchase, 3 days to use it/)).toBeVisible();
  const sent = async () => (await mock.notifications()).filter((n) => n.payload.kind === "broadcast");
  await expect.poll(async () => (await sent()).length).toBe(2);
  expect((await sent())[0]?.payload.body).toMatch(/^Drop by this week\n.*\+2/);

  // The guest and the cashier see the bonus.
  await guest.goto(`/cards/${businessId}`);
  const bonus = guest.getByRole("region", { name: "A bonus for you" });
  await expect(bonus.getByText(/Bonus \+2 stamps: last day /)).toBeVisible();
  await openRegister(staff, registerId);
  await openCustomer(staff, marker);
  await expect(customerPanel(staff, marker).getByText(/🎁 \+2 stamps with this accrual/)).toBeVisible();

  // Welcome 1 + the accrual 1 + the bonus 2; the card stays open and loses the offer.
  await accrue(staff, 1);
  await expect(customerPanel(staff, marker).getByText("+2 personal bonus")).toBeVisible();
  await expect(stamps(guest, 4)).toBeVisible();
  await expect(bonus).toHaveCount(0);
  await expect(customerPanel(staff, marker).getByText(/🎁/)).toHaveCount(0);

  // The next accrual adds nothing more.
  await accrue(staff, 1);
  await expect(stamps(guest, 5)).toBeVisible();

  // After the deadline the other guest has no bonus.
  await late.goto(`/cards/${businessId}`);
  await expect(late.getByRole("region", { name: "A bonus for you" })).toBeVisible();
  await mock.sdk.testSupport.setClock(noon + 4 * day);
  await scan(late, registerCode);
  await expect(late.getByRole("region", { name: "A bonus for you" })).toHaveCount(0);
  await openRegister(staff, registerId);
  await openCustomer(staff, lateMarker);
  await accrue(staff, 1);
  await expect(stamps(late, 2)).toBeVisible();
});

test("the win-back reminder brings a bonus", async ({ mock, staff, guest }) => {
  const { now } = await mock.sdk.testSupport.setClock(0);
  const noon = (12 * 3600 - moscowSeconds(new Date(now)) + day) % day;
  await mock.sdk.testSupport.setClock(noon);
  const { business, registerId, registerCode } = await mock.seedOwner(staff, { plan: { features: ["reminders"] } });
  await staff.goto(`/programs/${business.programId}`);
  await staff.getByRole("switch", { name: "We miss you" }).click();
  await staff.getByLabel("“We miss you” after, days").fill("7");
  await staff.getByRole("switch", { name: "Add a bonus" }).click();
  await staff.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();
  await staff.reload();
  await expect(staff.getByLabel("Bonus size")).toHaveValue("1");
  await expect(staff.getByLabel("Days to use it")).toHaveValue("7");

  const { businessId } = await scan(guest, registerCode);
  await turnOnNotifications(guest);
  await mock.sdk.testSupport.setClock(noon + 7 * day + 60);
  await expect.poll(async () => (await mock.notifications()).filter((n) => n.payload.kind === "reminder.winBack").length).toBe(1);
  await guest.goto(`/cards/${businessId}`);
  await expect(guest.getByText(/Bonus \+1 stamp: last day /)).toBeVisible();

  const { marker } = await scan(guest, registerCode);
  await openRegister(staff, registerId);
  await openCustomer(staff, marker);
  await accrue(staff, 1);
  await expect(stamps(guest, 3)).toBeVisible();
  await expect(guest.getByRole("region", { name: "A bonus for you" })).toHaveCount(0);
});
