// "Guests who came back" (`/reports/came-back`): two guests come after a Broadcast, but only one had been away.
import { expect, test } from "../src/fixtures.ts";
import { scan, turnOnNotifications } from "../src/guest.ts";

const day = 86400;

/** Seconds since local midnight of `at` in Moscow. */
function moscowSeconds(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return part("hour") * 3600 + part("minute") * 60 + part("second");
}

test("the Owner sees who came back after a Broadcast", async ({ mock, staff, newGuest }) => {
  // Outside quiet hours: noon in Moscow (the guests' Location has no time zone).
  const { now } = await mock.sdk.testSupport.setClock(0);
  const noon = (12 * 3600 - moscowSeconds(new Date(now)) + day) % day;
  await mock.sdk.testSupport.setClock(noon);
  const { business, registerCode } = await mock.seedOwner(staff, { plan: { features: ["broadcasts"] } });

  await staff.goto("/reports");
  await staff.getByRole("link", { name: "Guests who came back" }).click();
  await expect(staff.getByRole("heading", { level: 1, name: "Guests who came back" })).toBeVisible();
  await expect(staff.getByText(/No broadcasts or reminders were sent/)).toBeVisible();

  const away = await newGuest();
  await scan(away, registerCode);
  await turnOnNotifications(away);

  // Two weeks later another guest comes for the first time, and a day after that the Broadcast goes out.
  await mock.sdk.testSupport.setClock(noon + 14 * day);
  const regular = await newGuest();
  await scan(regular, registerCode);
  await turnOnNotifications(regular);
  await mock.sdk.testSupport.setClock(noon + 15 * day);
  await mock.signInStaff(staff.context(), business.businessId, "owner");
  await staff.goto("/broadcasts/new");
  await staff.getByLabel("Title").fill("New menu");
  await staff.getByLabel("Text").fill("Try our cocoa");
  await staff.getByRole("button", { name: "Save draft" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();
  await staff.getByRole("button", { name: "Send" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Send" }).click();
  await expect(staff.getByText("Queued for 2 customers.")).toBeVisible();
  await expect.poll(async () => (await mock.notifications()).filter((n) => n.payload.kind === "broadcast").length).toBe(2);

  const row = staff.getByRole("table", { name: "By message" }).getByRole("row", { name: /New menu/ });
  await staff.goto("/reports/came-back");
  await expect(row.getByRole("cell")).toHaveText(["2", "0", "1", "0"]);

  await mock.sdk.testSupport.setClock(noon + 16 * day);
  await scan(away, registerCode);
  await scan(regular, registerCode);
  await staff.reload();
  await expect(row.getByRole("cell")).toHaveText(["2", "2", "1", "1"]);
  await expect(staff.getByRole("region", { name: "Came back" }).getByText("1", { exact: true })).toBeVisible();
  // The seeded Program has no receipts.
  await expect(staff.getByRole("columnheader", { name: /Receipts/ })).toHaveCount(0);
});

test("a Cashier cannot open the report", async ({ mock, staff }) => {
  const business = await mock.seedBusiness();
  await mock.signInStaff(staff.context(), business.businessId, "cashier");
  await staff.goto("/reports/came-back");
  await expect(staff).toHaveURL(/\/registers/);
  await expect(staff.getByRole("heading", { name: "Guests who came back" })).toHaveCount(0);
});
