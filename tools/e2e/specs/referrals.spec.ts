// Referrals (docs/protocol.md, «Приглашение друга»): a guest shares their Referral link, a friend opens it
// and gets a card at once; with the friend's first staff accrual both get their bonus and the referrer
// gets a Service notification.
import { accrue, customerStamps, openCustomer, openRegister } from "../src/admin.ts";
import { expect, seededProgram, test } from "../src/fixtures.ts";
import { scan, stamps, tapNewestNotification, turnOnNotifications } from "../src/guest.ts";

const referral = { counter: "stamps", referrerBonus: 2, friendBonus: 1, maxPer30Days: 5 };

test("a guest invites a friend and both get their bonus after the friend's first purchase", async ({ mock, staff, guest, newGuest }) => {
  const { registerId, registerCode } = await mock.seedOwner(staff, {
    plan: { features: ["referrals"] },
    program: { ...seededProgram, referral },
  });

  // Sharing is not available in the test browser: the link is copied (and kept for the test).
  await guest.addInitScript(() => {
    Reflect.deleteProperty(Navigator.prototype, "share");
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => void ((window as unknown as { copied: string }).copied = text) },
      configurable: true,
    });
  });

  // The referrer: a regular guest with the welcome Stamp and notifications on.
  await scan(guest, registerCode);
  await expect(stamps(guest, 1)).toBeVisible();
  await turnOnNotifications(guest);
  await expect(guest.getByText("For a friend: 2 stamps for you, 1 stamp for your friend after their first purchase.")).toBeVisible();
  await guest.getByRole("button", { name: "Invite a friend" }).click();
  await expect(guest.getByText("Link copied: send it to a friend.")).toBeVisible();
  const link = await guest.evaluate(() => (window as unknown as { copied: string }).copied);
  expect(link).toMatch(/^http:\/\/localhost:4173\/invite\?code=[0-9A-Z]{12}$/);

  // The friend opens the link in another phone: a card at once, without the welcome Stamp, with a promise.
  const friend = await newGuest();
  await friend.goto(link);
  await friend.waitForURL(/\/cards\/[^/?]+$/);
  await expect(stamps(friend, 0)).toBeVisible();
  await expect(friend.getByText("After your first purchase: +1 stamp from your friend")).toBeVisible();

  // At the café the friend scans the register and the Cashier accrues one Stamp.
  await openRegister(staff, registerId);
  const { marker } = await scan(friend, registerCode);
  await openCustomer(staff, marker);
  await accrue(staff, 1);
  await expect(customerStamps(staff, marker, 2)).toBeVisible();

  // The friend has the Stamp and the friend bonus; the promise is gone.
  await expect(stamps(friend, 2)).toBeVisible();
  await expect(friend.getByText("After your first purchase: +1 stamp from your friend")).toHaveCount(0);

  // The referrer got the bonus and a notification that opens the card.
  await guest.reload();
  await expect(stamps(guest, 3)).toBeVisible();
  await tapNewestNotification(guest, /\/cards\/[^/?]+$/);
  await expect(stamps(guest, 3)).toBeVisible();

  // A second visit of the friend gives no more bonuses.
  await accrue(staff, 1);
  await expect(customerStamps(staff, marker, 3)).toBeVisible();
  await guest.reload();
  await expect(stamps(guest, 3)).toBeVisible();
});
