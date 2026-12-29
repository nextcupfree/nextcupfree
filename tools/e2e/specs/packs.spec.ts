// Prepaid packs (docs/protocol.md «Абонементы»): the Owner puts a pack on sale, the register records the sale and
// writes servings off without a confirmation of the guest, who sees every change; undo, refund, and no write-off
// without a recent Scan of this Register.
import { customerPanel, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan, turnOnNotifications } from "../src/guest.ts";

test("a guest buys a pack, uses it without confirming, and the Owner refunds the rest", async ({ mock, staff, guest }) => {
  const { registerId, registerCode } = await mock.seedOwner(staff);
  await staff.goto("/packs");
  await staff.getByRole("button", { name: "Add a pack" }).click();
  await staff.getByLabel("Name").fill("10 coffees");
  await staff.getByLabel("Number of servings").fill("10");
  await staff.getByLabel(/Price of the whole pack/).fill("1600");
  await staff.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByRole("cell", { name: "10 coffees" })).toBeVisible();

  const { marker } = await scan(guest, registerCode);
  const pack = guest.getByRole("region", { name: "Prepaid packs" });
  await expect(pack).toHaveCount(0);

  // The sale: the cashier takes the money at the till and records it.
  await openRegister(staff, registerId);
  await openCustomer(staff, marker);
  const panel = customerPanel(staff, marker);
  await panel.getByRole("button", { name: "Sell a prepaid pack" }).click();
  await expect(panel.getByText(/Take the payment at the till first: .*1,600/)).toBeVisible();
  await panel.getByRole("button", { name: "Paid, record it" }).click();
  await expect(panel.getByText("Pack recorded: 10 coffees.")).toBeVisible();
  await expect(pack.getByText("10 of 10 left")).toBeVisible();
  // Paid servings live only on this phone until the guest sets up recovery.
  await expect(pack.getByRole("link", { name: "set up card recovery" })).toBeVisible();

  // A write-off needs no notifications and no confirmation; the guest sees it at once and it can be undone.
  await panel.getByRole("button", { name: "Write off 3" }).click();
  await expect(panel.getByText(/Written off: 3, 7 left/)).toBeVisible();
  await expect(pack.getByText("7 of 10 left")).toBeVisible();
  await panel.getByRole("button", { name: "Give back 3" }).click();
  await expect(panel.getByText("Given back to the pack: 3.")).toBeVisible();
  await expect(pack.getByText("10 of 10 left")).toBeVisible();

  // With notifications on, every write-off is also a notification.
  await turnOnNotifications(guest);
  await panel.getByRole("button", { name: "Write off 2" }).click();
  await expect(pack.getByText("8 of 10 left")).toBeVisible();
  const used = async () => (await mock.notifications()).filter((n) => n.payload.kind === "pack.used");
  await expect.poll(async () => (await used()).length).toBe(1);
  expect((await used())[0]?.payload.body).toContain("10 coffees");

  await pack.getByRole("button", { name: "Pack history" }).click();
  const history = pack.getByRole("list", { name: "Pack history" }).getByRole("listitem");
  await expect(history).toHaveCount(4);
  await expect(history.nth(0)).toContainText("Used −2");
  await expect(history.nth(1)).toContainText("Use undone +3");
  await expect(history.nth(3)).toContainText("Purchase +10");

  // Half a day later the guest is not at the register: nothing can be written off.
  await mock.sdk.testSupport.setClock(12 * 3600);
  await panel.getByRole("button", { name: "Write off 1" }).click();
  await expect(panel.getByText("Ask the guest to scan the code of this register and try again.")).toBeVisible();
  await expect(pack.getByText("8 of 10 left")).toBeVisible();

  // The refund closes the pack.
  await staff.goto("/packs");
  const sold = staff.getByRole("table", { name: "Packs sold" }).getByRole("row").nth(1);
  await expect(sold).toContainText("8 of 10");
  await sold.getByRole("button", { name: "Refund" }).click();
  await staff.getByLabel(/Refund amount/).fill("1200");
  await staff.getByRole("button", { name: "Record the refund" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Record", exact: true }).click();
  await expect(sold).toContainText(/Refunded .*1,200/);
  await expect(pack).toHaveCount(0);
});

test("a guest with a pack is warned before deleting the data", async ({ mock, staff, guest }) => {
  const { registerId, registerCode } = await mock.seedOwner(staff);
  await staff.goto("/packs");
  await staff.getByRole("button", { name: "Add a pack" }).click();
  await staff.getByLabel("Name").fill("5 lunches");
  await staff.getByLabel("Number of servings").fill("5");
  await staff.getByLabel(/Price of the whole pack/).fill("2000");
  await staff.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByRole("cell", { name: "5 lunches" })).toBeVisible();
  const { marker } = await scan(guest, registerCode);
  await openRegister(staff, registerId);
  await openCustomer(staff, marker);
  await staff.getByRole("button", { name: "Sell a prepaid pack" }).click();
  await staff.getByRole("button", { name: "Paid, record it" }).click();
  await expect(guest.getByText("5 of 5 left")).toBeVisible();

  await guest.goto("/settings");
  await guest.getByRole("button", { name: "Delete my data" }).click();
  await expect(guest.getByText(/You will lose servings you have paid for/)).toBeVisible();
  await expect(guest.getByText(/5 lunches, 5 left/)).toBeVisible();
  await guest.getByRole("button", { name: "Yes, delete" }).click();
  await expect(guest.getByText("Your data has been deleted.")).toBeVisible();

  await staff.goto("/packs");
  await expect(staff.getByRole("table", { name: "Packs sold" }).getByRole("row").nth(1)).toContainText("The guest deleted their data");
});
