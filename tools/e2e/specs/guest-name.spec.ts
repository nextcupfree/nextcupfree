// The guest's name (docs/protocol.md, «Имя гостя») and a discount as the birthday gift: the Owner sets the
// discount with a text; the guest enters a name and a birthday in one window; on the gift days the cashier
// sees the name, the discount and the text (never the date); the guest deletes the name.
import { accrue, customerPanel, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { openDetails, pickBirthday, scan, stamps } from "../src/guest.ts";
import { moscow } from "../src/time.ts";

const day = 86400;

test("guest name and a birthday discount at the register", async ({ staff, guest, mock }) => {
  const { now } = await mock.sdk.testSupport.setClock(0);
  const { business, registerId, registerCode } = await mock.seedOwner(staff, { plan: { features: ["birthday"] } });
  await staff.goto(`/programs/${business.programId}`);
  await staff.getByRole("switch", { name: "Birthday gift" }).click();
  await staff.getByRole("radio", { name: "Discount on the purchase" }).check();
  await staff.getByLabel("Discount, %").fill("10");
  await staff.getByLabel("Text for the guest and the cashier").fill("On the whole menu");
  await staff.getByLabel("Days before and after the birthday").fill("3");
  await staff.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();

  const { marker } = await scan(guest, registerCode);
  const details = await openDetails(guest, "Add your name");
  await expect(details.getByText("Tell us your birthday: 10% off your purchase")).toBeVisible();
  await expect(details.getByText("On the whole menu")).toBeVisible();
  await details.getByLabel("Name", { exact: true }).fill("Anna");
  await details.getByRole("checkbox", { name: /processing of my name/ }).check();
  // 40 days ahead: more than 30 before the gift days, so the gift is for this year.
  await pickBirthday(details, moscow(new Date(Date.parse(now) + 40 * day * 1000)));
  await details.getByRole("button", { name: "Save" }).click();
  await expect(details).toBeHidden();

  // Before the gift days: the name only.
  await openRegister(staff, registerId);
  await openCustomer(staff, marker);
  const panel = customerPanel(staff, marker);
  await expect(panel.getByText("Anna", { exact: true })).toBeVisible();
  await expect(panel.getByText(/🎂/)).toHaveCount(0);

  // On the birthday (the staff session of a month ago has expired: sign in again).
  await mock.sdk.testSupport.setClock(40 * day);
  await staff.context().clearCookies();
  await mock.signInStaff(staff.context(), business.businessId, "owner");
  await openRegister(staff, registerId);
  await scan(guest, registerCode);
  await expect(guest.getByRole("region", { name: "Birthday" }).getByText("Your discount is 10%")).toBeVisible();
  await openCustomer(staff, marker);
  const discount = panel.getByText("🎂 Birthday: 10% discount, apply it at the register");
  await expect(panel.getByText("Anna", { exact: true })).toBeVisible();
  await expect(discount).toBeVisible();
  await expect(panel.getByText("On the whole menu")).toBeVisible();

  // The Accrual has no gift of its own: welcome 1 + 1. The name and the discount stay.
  await accrue(staff, 1);
  await expect(stamps(guest, 2)).toBeVisible();
  await expect(staff.getByText(/birthday gift/)).toHaveCount(0);
  await expect(panel.getByText("Anna", { exact: true })).toBeVisible();
  await expect(discount).toBeVisible();

  // The name is deleted: after the next Scan the cashier no longer sees it.
  const opened = await openDetails(guest, "My details");
  await opened.getByRole("button", { name: "Delete the name" }).click();
  await expect(opened.getByLabel("Name", { exact: true })).toHaveValue("");
  await expect(opened.getByRole("button", { name: "Delete the name" })).toHaveCount(0);
  await scan(guest, registerCode);
  await expect(panel.getByText("Anna", { exact: true })).toHaveCount(0);
  await expect(discount).toBeVisible();
});
