// Accrual signals (`/reports/accruals`): the Owner sees many Accruals to one guest and an Accrual without a recent Scan.
import { accrue, customerPanel, openCustomer, openRegister } from "../src/admin.ts";
import { expect, seededProgram, test } from "../src/fixtures.ts";
import { scan } from "../src/guest.ts";

// The Customer never reaches the Reward cost or the daily limit here.
const program = {
  ...seededProgram,
  counters: { stamps: { ...seededProgram.counters["stamps"], maxPerDay: 20 } },
  rewards: seededProgram.rewards.map((reward) => ({ ...reward, cost: 20 })),
};

test("the Owner sees the signals and the Accruals behind them", async ({ mock, staff, newStaff, newGuest }) => {
  const { business, registerId, registerCode } = await mock.seedOwner(staff, { program });
  const cashier = await newStaff();
  await mock.signInStaff(cashier.context(), business.businessId, "cashier");
  await openRegister(cashier, registerId);

  // An ordinary visit gives no signal.
  const ordinary = await scan(await newGuest(), registerCode);
  await openCustomer(cashier, ordinary.marker);
  await accrue(cashier, 1);
  await staff.goto("/reports");
  await staff.getByRole("link", { name: "Accruals worth checking" }).click();
  await expect(staff.getByRole("heading", { level: 1, name: "Accruals worth checking" })).toBeVisible();
  const many = staff.getByRole("region", { name: "Many accruals to one guest" });
  const unscanned = staff.getByRole("region", { name: "Accruals without a recent scan" });
  await expect(many.getByText("Nothing unusual in this period.")).toBeVisible();
  await expect(unscanned.getByText("Nothing unusual in this period.")).toBeVisible();

  // Three Accruals to one guest on one Scan. The amounts differ, so each confirmation is a new text.
  const { marker } = await scan(await newGuest(), registerCode);
  await openCustomer(cashier, marker);
  for (const amount of [1, 2, 3]) await accrue(cashier, amount);
  await staff.reload();
  await expect(many.getByRole("row", { name: marker })).toBeVisible();
  await expect(many.getByRole("row", { name: ordinary.marker })).toHaveCount(0);
  await expect(unscanned.getByText("Nothing unusual in this period.")).toBeVisible();

  // The card stays open on the register for 31 minutes; then one more Accrual.
  await mock.sdk.testSupport.setClock(31 * 60);
  await expect(customerPanel(cashier, marker)).toBeVisible();
  await accrue(cashier, 1);
  await staff.reload();
  await expect(unscanned.getByRole("row", { name: "1 of 5" })).toBeVisible();
  await unscanned.getByRole("button", { name: /^Show accruals/ }).click();
  const list = unscanned.getByRole("table", { name: /^Show accruals/ });
  await expect(list.getByRole("row")).toHaveCount(2);
  await expect(list.getByRole("row", { name: marker })).toContainText("+1");
});

test("a Cashier cannot open the signals", async ({ mock, staff }) => {
  const business = await mock.seedBusiness();
  await mock.signInStaff(staff.context(), business.businessId, "cashier");
  await staff.goto("/reports/accruals");
  await expect(staff).toHaveURL(/\/registers/);
  await expect(staff.getByRole("heading", { name: "Accruals worth checking" })).toHaveCount(0);
});
