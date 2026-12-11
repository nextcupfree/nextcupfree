// Points and cashback (docs/protocol.md, «Баллы»): the Owner sets up a points Program, the Cashier
// accrues points from a bill, the guest confirms a points discount, and an idle balance expires.
import { customerPanel, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan, tapNewestNotification, turnOnNotifications } from "../src/guest.ts";

const day = 86400;

test("a points Program: cashback from a bill, a points discount and the expiry", async ({ mock, staff, guest }) => {
  const { business, registerId, registerCode } = await mock.seedOwner(staff);

  // The free plan has one active Program: the Owner turns the seeded stamps one off first.
  await staff.goto(`/programs/${business.programId}`);
  await staff.getByRole("button", { name: "Turn off" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Turn off" }).click();
  await staff.waitForURL(/\/programs$/);

  // A points Program: 5 % cashback and up to 30 % of a bill by default, «Coffee» for 150 points, expiry after 90 days.
  await staff.getByRole("button", { name: "New program" }).click();
  await staff.getByRole("link", { name: /Points and cashback/ }).click();
  await expect(staff.getByRole("form", { name: "New program" })).toBeVisible();
  await staff.getByRole("button", { name: "Add a reward" }).click();
  await staff.getByLabel("Reward 1", { exact: true }).fill("Coffee");
  await staff.getByLabel("Points for reward 1").fill("150");
  await staff.getByLabel("Expiry, days without visits").fill("90");
  await staff.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();

  // The guest scans and turns notifications on; the Cashier enters a 500 ₽ bill: +25 points.
  await openRegister(staff, registerId);
  const { businessId, marker } = await scan(guest, registerCode);
  await turnOnNotifications(guest);
  await openCustomer(staff, marker);
  const panel = customerPanel(staff, marker);
  await panel.getByLabel("Bill, ₽").fill("500");
  await expect(panel.getByText("+25 points")).toBeVisible();
  await panel.getByRole("button", { name: "Add points", exact: true }).click();
  await expect(panel.getByText("25 points added")).toBeVisible();
  await expect(guest.getByText("25 points", { exact: true })).toBeVisible();

  // The Owner corrects the balance to 500.
  await panel.getByRole("button", { name: "Correct balance" }).click();
  const correction = staff.getByRole("form", { name: "Correct balance" });
  await correction.getByLabel("Change").fill("475");
  await correction.getByLabel("Reason").fill("Old paper card");
  await correction.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByText("Balance corrected.")).toBeVisible();
  await expect(panel.getByText("500 points", { exact: true })).toBeVisible();

  // A points discount: 240 ₽ of an 800 ₽ bill (30 %), confirmed by the guest's tap.
  await panel.getByLabel("Bill to pay, ₽").fill("800");
  await expect(panel.getByText("Up to 240 ₽ with points")).toBeVisible();
  await expect(panel.getByLabel("Discount, ₽")).toHaveValue("240");
  await panel.getByRole("button", { name: "Pay with points" }).click();
  await expect(panel.getByText("Waiting for the guest to confirm…")).toBeVisible();
  await tapNewestNotification(guest);
  await expect(guest.getByText("Discount confirmed: 240 ₽ off a 800 ₽ bill with points. Show this screen to the cashier.")).toBeVisible();
  await expect(panel.getByText("✅ Confirmed — 240 ₽ off with points.")).toBeVisible();
  await expect(panel.getByText("260 points", { exact: true })).toBeVisible();

  // Points for the paid part: 560 ₽ → +28.
  await panel.getByRole("button", { name: "Add points for the paid 560 ₽" }).click();
  await expect(panel.getByLabel("Bill, ₽")).toHaveValue("560");
  await expect(panel.getByText("+28 points")).toBeVisible();
  await panel.getByRole("button", { name: "Add points", exact: true }).click();
  await expect(panel.getByText("28 points added")).toBeVisible();
  await expect(panel.getByText("288 points", { exact: true })).toBeVisible();

  // The Operation log shows the bills of the accruals and of the discount.
  await staff.goto("/operations");
  const log = staff.getByRole("table");
  await expect(log.getByRole("cell", { name: "500 ₽", exact: true })).toHaveCount(1);
  await expect(log.getByRole("cell", { name: "800 ₽", exact: true })).toHaveCount(1);
  await expect(log.getByRole("cell", { name: "560 ₽", exact: true })).toHaveCount(1);

  // 90 days without a change: the whole balance expires.
  await guest.goto(`/cards/${businessId}`);
  await expect(guest.getByText(/^Expire on /)).toBeVisible();
  await mock.sdk.testSupport.setClock(90 * day + 60);
  await expect(async () => {
    await guest.reload();
    await expect(guest.getByText("0 points", { exact: true })).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  await expect(guest.getByText(/^Expire on /)).toHaveCount(0);

  // The expiry is in the Operation log. Ninety days later the Owner signs in again: Staff sessions do not last that long.
  await mock.signInStaff(staff.context(), business.businessId, "owner");
  await staff.reload();
  await expect(log.getByRole("cell", { name: "Expiry", exact: true })).toHaveCount(1);
  await expect(log.getByRole("cell", { name: "-288", exact: true })).toHaveCount(1);
});
