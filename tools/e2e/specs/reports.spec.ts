// Basic Statistics (docs/protocol.md, «Язык отчётов»): the Owner sees the guest's visit and Stamps on the Statistics page.
import { accrue, customerStamps, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan } from "../src/guest.ts";

test("the Owner sees customers, visits, Stamps and top guests", async ({ mock, staff, guest }) => {
  const { registerId, registerCode } = await mock.seedOwner(staff);
  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);
  await openCustomer(staff, marker);
  await accrue(staff, 2);
  await expect(customerStamps(staff, marker, 3)).toBeVisible();

  await staff.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Statistics" }).click();
  await expect(staff.getByRole("heading", { level: 1, name: "Statistics" })).toBeVisible();
  const card = (name: string) => staff.getByRole("region", { name, exact: true });

  await expect(card("Customers").getByText("1", { exact: true })).toBeVisible();
  await expect(card("Subscribers").getByText("0", { exact: true })).toBeVisible();
  await expect(card("Retention, 7 days").getByText("—", { exact: true })).toBeVisible();
  await expect(card("Visits").locator("svg")).toBeVisible();
  await expect(card("Visits").getByRole("cell", { name: "1", exact: true })).toHaveCount(1);
  // Welcome Stamp + 2 at the register.
  await expect(card("Stamps given").getByRole("cell", { name: "3", exact: true })).toHaveCount(1);
  await expect(card("Busiest days").getByRole("row")).toHaveCount(8);
  const top = card("Top guests").getByRole("listitem");
  await expect(top).toHaveCount(1);
  await expect(top).toHaveText(`${marker}1 visits`);
});

test("a free plan shows the breakdowns and the builder locked", async ({ mock, staff }) => {
  await mock.seedOwner(staff);
  await staff.goto("/reports");
  await expect(staff.getByRole("heading", { level: 1, name: "Statistics" })).toBeVisible();
  for (const name of ["Visits by location", "Guests by location", "Stamps by cashier", "Rewards by cashier"]) {
    await expect(staff.getByRole("region", { name, exact: true }).getByText(/Available on a paid plan/)).toBeVisible();
  }
  await expect(staff.getByRole("link", { name: "Report builder 🔒" })).toBeVisible();
  await staff.getByRole("link", { name: "Report builder 🔒" }).click();
  await expect(staff.getByText(/The report builder is available on a paid plan/)).toBeVisible();
});
