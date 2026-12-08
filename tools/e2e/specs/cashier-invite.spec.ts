// Cashiers join only by invite with a personal account (docs/protocol.md, `staff.invite`).
import { accrue, customerStamps, expectCheckEmail, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test, testEmail } from "../src/fixtures.ts";
import { scan, stamps } from "../src/guest.ts";

test("an invited Cashier signs in, sees only the Register pages and accrues", async ({ mock, staff, newStaff, guest }) => {
  const { registerId, registerCode } = await mock.seedOwner(staff);

  // The Owner creates an invite.
  await staff.goto("/staff");
  const form = staff.getByRole("form", { name: "Invite" });
  await form.getByRole("radio", { name: "Cashier" }).check();
  await form.getByRole("button", { name: "Create invite" }).click();
  const ready = staff.getByRole("region", { name: "The invite is ready" });
  await expect(ready.getByRole("img", { name: "Invite QR code" })).toBeVisible();
  const inviteUrl = await ready.locator("input[readonly]").inputValue();
  expect(inviteUrl).toMatch(/^http:\/\/localhost:4174\/invite\/.+/);

  // The Cashier opens the link on their own device and signs in by email.
  const cashier = await newStaff();
  const email = testEmail("cashier");
  await cashier.goto(inviteUrl);
  await cashier.getByLabel("Your email").fill(email);
  await cashier.getByLabel("Your name").fill("Anna");
  await cashier.getByRole("button", { name: "Accept the invite" }).click();
  await expectCheckEmail(cashier);
  await cashier.goto(`/sign-in?token=${await mock.emailToken(email, "invite")}`);
  await cashier.waitForURL("**/registers");

  const nav = cashier.getByRole("navigation");
  await expect(nav.getByRole("link")).toHaveText(["Register", "Operation log", "Account"]);
  await cashier.goto("/setup");
  await cashier.waitForURL("**/registers");

  // The Cashier works the Register.
  await openRegister(cashier, registerId);
  const { marker } = await scan(guest, registerCode);
  await openCustomer(cashier, marker);
  await accrue(cashier, 1);
  await expect(customerStamps(cashier, marker, 2)).toBeVisible();
  await expect(stamps(guest, 2)).toBeVisible();

  // The Operation log attributes the Accrual to the Cashier: "you" for the Cashier, their name for the Owner.
  const accrualRow = (page: typeof cashier) =>
    page.getByRole("table").getByRole("row").filter({ has: page.getByRole("cell", { name: "Accrual", exact: true }) });
  await cashier.goto("/operations");
  await expect(accrualRow(cashier)).toHaveCount(1);
  await expect(accrualRow(cashier).getByRole("cell", { name: "you", exact: true })).toBeVisible();
  await staff.goto("/operations");
  await expect(accrualRow(staff).getByRole("cell", { name: "Anna", exact: true })).toBeVisible();
});
