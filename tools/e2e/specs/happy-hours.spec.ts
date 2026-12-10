// Happy hours (docs/protocol.md, «Счастливые часы»): the Owner sets a window in the program editor; the
// guest card and the register show it while it lasts, and a staff accrual in it gets the bonus.
import { accrue, customerStamps, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan, stamps } from "../src/guest.ts";

test("the Owner sets happy hours and an accrual in them gets the bonus", async ({ mock, staff, guest }) => {
  const { registerId, registerCode, business } = await mock.seedOwner(staff, { plan: { features: ["happyHours"] } });

  // Every day, all day, +100 %: the window is open whatever the time of the run.
  await staff.goto(`/programs/${business.programId}`);
  await staff.getByRole("switch", { name: "Bonus at chosen hours" }).click();
  const slot = staff.getByRole("group", { name: "Window 1" });
  await slot.getByRole("button", { name: "Sat" }).click();
  await slot.getByRole("button", { name: "Sun" }).click();
  await slot.getByLabel("From").fill("00:00");
  await slot.getByRole("checkbox", { name: "Until 24:00" }).check();
  await slot.getByLabel("Bonus, %").fill("100");
  await staff.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();
  await staff.reload();
  await expect(staff.getByRole("group", { name: "Window 1" }).getByRole("button", { name: "Sun" })).toHaveAttribute("aria-pressed", "true");

  await openRegister(staff, registerId);
  await expect(staff.getByText("Happy hours now +100%")).toBeVisible();

  const { marker } = await scan(guest, registerCode);
  await expect(guest.getByText("Happy hours now: +100% until 24:00")).toBeVisible();
  await expect(guest.getByText("Every day 00:00–24:00 · +100%")).toBeVisible();
  await expect(stamps(guest, 1)).toBeVisible();

  // The welcome Stamp, +1 and the happy hour bonus +1.
  await openCustomer(staff, marker);
  await accrue(staff, 1);
  await expect(staff.getByText("+1 happy hours")).toBeVisible();
  await expect(customerStamps(staff, marker, 3)).toBeVisible();
  await expect(stamps(guest, 3)).toBeVisible();
});
