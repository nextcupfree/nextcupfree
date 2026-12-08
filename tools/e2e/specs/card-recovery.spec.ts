// Losing the cookie must not lose Stamps: card recovery by email (roadmap "Guest app (MVP)").
import { accrue, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test, testEmail } from "../src/fixtures.ts";
import { scan, stamps } from "../src/guest.ts";

test("a guest links an email and restores the card on a new device", async ({ mock, staff, guest, newGuest }) => {
  const { business, registerId, registerCode } = await mock.seedOwner(staff);
  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);
  await openCustomer(staff, marker);
  await accrue(staff, 3);
  await expect(stamps(guest, 4)).toBeVisible();

  // Link the email on the first device.
  const email = testEmail("guest");
  await guest.goto("/settings");
  const save = guest.locator("form", { has: guest.getByRole("button", { name: "Link email" }) });
  await save.getByLabel("Email").fill(email);
  await save.getByRole("button", { name: "Link email" }).click();
  await expect(save.getByText("Check your inbox: the link is valid for 15 minutes.")).toBeVisible();
  await guest.goto(`/recover?token=${await mock.emailToken(email, "guest-recovery")}`);
  await expect(guest.getByText("Your cards are restored.")).toBeVisible();
  await guest.goto("/settings");
  // The server returns the linked email masked.
  await expect(guest.getByText("Email: g***@example.test")).toBeVisible();

  // A new device with no cookie restores the card by email.
  const phone = await newGuest();
  await phone.goto("/settings");
  const restore = phone.locator("form", { has: phone.getByRole("button", { name: "Send link" }) });
  await restore.getByLabel("Email").fill(email);
  await restore.getByRole("button", { name: "Send link" }).click();
  await expect(restore.getByText("Check your inbox: the link is valid for 15 minutes.")).toBeVisible();
  await phone.goto(`/recover?token=${await mock.emailToken(email, "guest-recovery")}`);
  await expect(phone.getByText("Your cards are restored.")).toBeVisible();

  await phone.goto(`/cards/${business.businessId}`);
  await expect(stamps(phone, 4)).toBeVisible();
  await expect(phone.locator(".ncf-card-page__marker .ncf-guest-marker")).toHaveText(marker);
});
