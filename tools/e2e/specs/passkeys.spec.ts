// Passkeys through the real browser API on both apps (roadmap "Admin app (MVP)" sign-in and
// "Guest app (MVP)" card recovery), with Chromium's virtual authenticator standing in for the phone.
import { accrue, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan, stamps } from "../src/guest.ts";
import { addPasskeyDevice, copyPasskeys, passkeysOf } from "../src/webauthn.ts";

test("an Owner adds a passkey, signs out and signs in with it", async ({ mock, staff }) => {
  await mock.seedOwner(staff);
  const device = await addPasskeyDevice(staff);
  await staff.goto("/account");
  await staff.getByLabel("Device name").fill("Register tablet");
  await staff.getByRole("button", { name: "Add a passkey" }).click();
  await expect(staff.getByText("Passkey added. Use it next time you sign in.")).toBeVisible();
  expect(await passkeysOf(device)).toHaveLength(1);

  await staff.getByRole("button", { name: "Sign out" }).click();
  await staff.waitForURL("**/sign-in");
  await staff.getByRole("button", { name: "Sign in with a passkey" }).click();
  await expect(staff).not.toHaveURL(/\/sign-in/);
  await staff.goto("/account");
  await expect(staff.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("a guest saves the card with a passkey and restores it on a new phone", async ({ mock, staff, guest, newGuest }) => {
  const { business, registerId, registerCode } = await mock.seedOwner(staff);
  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);
  await openCustomer(staff, marker);
  await accrue(staff, 2);
  await expect(stamps(guest, 3)).toBeVisible();

  const oldPhone = await addPasskeyDevice(guest);
  await guest.goto("/settings");
  await guest.getByRole("button", { name: "Save with a passkey" }).click();
  await expect(guest.getByText("Passkey saved.")).toBeVisible();
  await expect(guest.getByText("Passkeys: 1")).toBeVisible();

  // A new phone with no cookie gets the passkey (as a synced passkey would) and restores the card.
  const phone = await newGuest();
  const newPhone = await addPasskeyDevice(phone);
  expect(await copyPasskeys(oldPhone, newPhone)).toBe(1);
  await phone.goto("/settings");
  await phone.getByRole("button", { name: "Restore with a passkey" }).click();
  // A restored phone lands on My cards with the card.
  await phone.waitForURL((url) => url.pathname === "/");
  await expect(phone.locator(`a[href="/cards/${business.businessId}"]`).getByRole("progressbar", { name: "3 of 6 stamps" })).toBeVisible();

  await phone.goto(`/cards/${business.businessId}`);
  await expect(stamps(phone, 3)).toBeVisible();
  await expect(phone.locator(".ncf-card-page__marker .ncf-guest-marker")).toHaveText(marker);
});
