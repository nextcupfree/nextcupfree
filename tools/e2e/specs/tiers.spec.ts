// Loyalty tiers (docs/protocol.md, «Уровни»): the Owner turns tiers on in the program editor; a staff
// accrual that reaches a level gives its Tier bonus at once, the register shows it, the guest sees the level.
import { accrue, customerPanel, customerStamps, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan, stamps } from "../src/guest.ts";

test("the Owner turns on tiers and a regular guest gets the Tier bonus with an accrual", async ({ mock, staff, guest }) => {
  const { business, registerId, registerCode } = await mock.seedOwner(staff, { plan: { features: ["tiers"] } });

  // One level from the first visit, +100 % to every accrual.
  await staff.goto(`/programs/${business.programId}`);
  await staff.getByRole("switch", { name: "Customer tiers" }).click();
  const level = staff.getByRole("group", { name: "Level 1" });
  await level.getByLabel("Name").fill("Silver");
  await level.getByLabel("Visits from").fill("1");
  await level.getByLabel("Bonus to accruals, %").fill("100");
  await staff.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();
  await staff.reload();
  await expect(staff.getByRole("group", { name: "Level 1" }).getByLabel("Name")).toHaveValue("Silver");

  // The guest has the welcome Stamp and no level yet.
  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);
  await expect(stamps(guest, 1)).toBeVisible();
  await expect(guest.getByText("1 more visit to “Silver”")).toBeVisible();

  // The first accrual reaches the level: +1 and the Tier bonus +1.
  await openCustomer(staff, marker);
  await accrue(staff, 1);
  await expect(staff.getByText("+1 tier bonus")).toBeVisible();
  await expect(customerStamps(staff, marker, 3)).toBeVisible();
  await expect(customerPanel(staff, marker).getByText("“Silver” level: +100% on every accrual")).toBeVisible();

  await expect(stamps(guest, 3)).toBeVisible();
  await expect(guest.getByText("“Silver” level: +100% on every accrual")).toBeVisible();
});
