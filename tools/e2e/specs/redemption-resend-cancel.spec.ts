// Redemption sequence (docs/protocol.md, "Последовательность списания"): "Send again", cancel by staff, 5-minute expiry.
import type { Page } from "@playwright/test";
import { accrueToReward, openCustomer, openCustomerId, openRegister, redeemButton } from "../src/admin.ts";
import { expect, type Mock, rewardTitle, test } from "../src/fixtures.ts";
import { scan, tapLinks, tapNewestNotification, turnOnNotifications } from "../src/guest.ts";

/** A Push-ready guest with a full card and a pending Redemption; returns the Customer id. */
async function pendingRedemption(mock: Mock, staff: Page, guest: Page): Promise<string> {
  const { registerId, registerCode } = await mock.seedOwner(staff);
  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);
  await turnOnNotifications(guest);
  await openCustomer(staff, marker);
  await accrueToReward(staff, marker);
  await redeemButton(staff, rewardTitle).click();
  await expect(staff.getByText("Waiting for the guest to confirm…")).toBeVisible();
  return openCustomerId(staff);
}

test("Send again delivers a new notification that confirms the Redemption", async ({ mock, staff, guest }) => {
  const customerId = await pendingRedemption(mock, staff, guest);
  await staff.getByRole("button", { name: "Send again" }).click();
  await expect(staff.getByText("The notification was sent again.")).toBeVisible();
  await expect.poll(async () => (await mock.notifications(customerId)).length).toBe(2);

  await tapNewestNotification(guest);
  await expect(guest.getByText(`Redemption confirmed: “${rewardTitle}”. Show this screen to the cashier.`)).toBeVisible();
  await expect(staff.getByText(`✅ Confirmed — hand over “${rewardTitle}”.`)).toBeVisible();
});

test("a cancelled Redemption cannot be confirmed", async ({ mock, staff, guest }) => {
  await pendingRedemption(mock, staff, guest);
  const [tap] = await tapLinks(guest);
  expect(tap).toBeDefined();

  await staff.getByRole("button", { name: "Cancel" }).click();
  await expect(staff.getByText("The redemption was cancelled.")).toBeVisible();

  await guest.goto(tap ?? "");
  await expect(guest.getByText("The link has expired or was already used.")).toBeVisible();
});

test("an unconfirmed Redemption expires after 5 minutes", async ({ mock, staff, guest }) => {
  await pendingRedemption(mock, staff, guest);
  const [tap] = await tapLinks(guest);

  await mock.sdk.testSupport.setClock(6 * 60);
  await expect(staff.getByText("Time is up — the guest did not confirm.")).toBeVisible();

  await guest.goto(tap ?? "");
  await expect(guest.getByText("The link has expired or was already used.")).toBeVisible();
});
