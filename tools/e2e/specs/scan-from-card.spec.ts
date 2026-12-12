// A guest who opened the card without the Register code (Home Screen, notification) scans it from the card.
import { openCustomer, openRegister } from "../src/admin.ts";
import { installCameraStub, showToCamera } from "../src/camera.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan } from "../src/guest.ts";
import { guestUrl } from "../src/urls.ts";

test("the guest scans the Register code from the card and the cashier sees them", async ({ mock, staff, guest }) => {
  await installCameraStub(guest.context());
  // The guest got the card at the first Location; the cashier works at the second and has not seen them yet.
  const { business, registerCode } = await mock.seedOwner(staff, { locations: 2 });
  const second = business.locations[1];
  if (!second) throw new Error("the server seeded one Location instead of two");
  const { businessId, marker } = await scan(guest, registerCode);
  await openRegister(staff, second.registerId);
  await expect(staff.getByRole("button", { name: `Open the card of ${marker}` })).toHaveCount(0);

  await guest.goto(`/cards/${businessId}`);
  await guest.getByRole("link", { name: "Scan a QR code" }).click();
  await expect(guest.getByRole("link", { name: "Back to the card" })).toHaveAttribute("href", `/cards/${businessId}`);
  await expect(guest.locator("video")).toBeVisible();

  const scanned = guest.waitForResponse((response) => response.url().endsWith("/api/v1/guest/scan") && response.ok());
  await showToCamera(guest, `${guestUrl}/q/${second.registerCode}`);
  await scanned;
  await guest.waitForURL(`**/cards/${businessId}`);
  await expect(guest.locator(".ncf-card-page__marker--scanned .ncf-guest-marker")).toHaveText(marker);

  await openCustomer(staff, marker);
});
