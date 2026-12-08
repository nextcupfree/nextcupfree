// A Redemption needs a Push-ready Customer (ADR-0002): "Redeem" stays disabled until the guest turns notifications on.
import { accrueToReward, customerPanel, openCustomer, openRegister, redeemButton } from "../src/admin.ts";
import { expect, rewardTitle, test } from "../src/fixtures.ts";
import { scan, stamps, turnOnNotifications } from "../src/guest.ts";

test("Redeem is enabled only once the guest turns notifications on", async ({ mock, staff, guest }) => {
  const { registerId, registerCode } = await mock.seedOwner(staff);
  await openRegister(staff, registerId);

  const { marker } = await scan(guest, registerCode);
  await openCustomer(staff, marker);
  await accrueToReward(staff, marker);
  await expect(stamps(guest, 6)).toBeVisible();

  const panel = customerPanel(staff, marker);
  await expect(panel.getByText("Notifications off")).toBeVisible();
  await expect(panel.getByText("The guest must turn on notifications on their card — a reward cannot be redeemed without them.")).toBeVisible();
  await expect(redeemButton(staff, rewardTitle)).toBeDisabled();

  // Push-ready arrives live over the Register's event stream, without a reload.
  await turnOnNotifications(guest);
  await expect(panel.getByText("🔔 Notifications on")).toBeVisible();
  await expect(redeemButton(staff, rewardTitle)).toBeEnabled();
  await expect(panel.getByText("The guest must turn on notifications on their card — a reward cannot be redeemed without them.")).toHaveCount(0);
});
