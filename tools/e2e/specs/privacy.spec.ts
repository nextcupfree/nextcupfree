// The guest's control over their data (roadmap "Guest app (MVP)"): My cards across Businesses,
// unsubscribing from a Business's offers (withdrawing the Marketing consent), deleting all data,
// and the privacy policy page.
import { accrue, accrueToReward, customerPanel, openCustomer, openRegister, redeemButton } from "../src/admin.ts";
import { expect, rewardTitle, test } from "../src/fixtures.ts";
import { scan, stamps, turnOnNotifications } from "../src/guest.ts";

test("My cards lists every Business, the latest visit first", async ({ mock, guest }) => {
  const first = await mock.seedBusiness({ name: "First Cafe" });
  const second = await mock.seedBusiness({ name: "Second Bakery" });
  await scan(guest, first.locations[0]?.registerCode ?? "");
  await scan(guest, second.locations[0]?.registerCode ?? "");
  await guest.goto("/");
  const cards = guest.getByRole("main").getByRole("listitem");
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(0)).toContainText("Second Bakery");
  await expect(cards.nth(1)).toContainText("First Cafe");

  await scan(guest, first.locations[0]?.registerCode ?? "");
  await guest.goto("/");
  await expect(cards.nth(0)).toContainText("First Cafe");
});

test("a guest unsubscribes from a Business and can no longer redeem", async ({ mock, staff, guest }) => {
  const { registerId, registerCode } = await mock.seedOwner(staff);
  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);
  await turnOnNotifications(guest);
  await openCustomer(staff, marker);
  await accrueToReward(staff, marker);
  await expect(redeemButton(staff, rewardTitle)).toBeEnabled();

  const consent = guest.getByRole("switch", { name: /Receive offers and news from/ });
  await expect(consent).toBeChecked();
  await consent.click();
  await expect(guest.getByText("Without notifications you cannot get a reward. Your balance stays.")).toBeVisible();
  await guest.getByRole("button", { name: "Unsubscribe" }).click();
  await expect(guest.getByText("🔔 Notifications on")).toHaveCount(0);
  await expect(stamps(guest, 6)).toBeVisible();

  // Push-ready needs the Marketing consent: the Cashier can no longer redeem (ADR-0002).
  await staff.reload();
  await openCustomer(staff, marker);
  await expect(customerPanel(staff, marker).getByText("Notifications off")).toBeVisible();
  await expect(redeemButton(staff, rewardTitle)).toBeDisabled();
});

test("a guest deletes their data: the cards are gone, the operations stay without them", async ({ mock, staff, guest }) => {
  const { business, registerId, registerCode } = await mock.seedOwner(staff);
  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);
  await openCustomer(staff, marker);
  await accrue(staff, 2);
  await expect(stamps(guest, 3)).toBeVisible();

  const codeResponse = guest.waitForResponse((response) => response.url().endsWith("/api/v1/guest/code") && response.ok());
  await guest.getByRole("button", { name: "Show my code" }).click();
  const { code } = (await (await codeResponse).json()) as { code: string };

  await guest.goto("/settings");
  await guest.getByRole("button", { name: "Delete my data" }).click();
  await expect(guest.getByText("Delete for sure? This cannot be undone.")).toBeVisible();
  await guest.getByRole("button", { name: "Yes, delete" }).click();
  await guest.waitForURL((url) => url.pathname === "/");
  await expect(guest.locator(`a[href="/cards/${business.businessId}"]`)).toHaveCount(0);

  // The Guest code shown before the deletion finds nobody.
  await staff.getByRole("button", { name: "Guest code" }).click();
  const lookup = staff.getByRole("region", { name: "Find a customer by Guest code" });
  await lookup.getByLabel("Or enter the code by hand").fill(code);
  await lookup.getByRole("button", { name: "Find" }).click();
  await expect(lookup.getByText("Code not found or expired — ask the guest to refresh it.")).toBeVisible();

  // Business reports keep the operations.
  await staff.goto("/operations");
  await expect(staff.getByRole("table").getByRole("cell", { name: "Accrual", exact: true })).toHaveCount(1);
});

test("the privacy policy names the operator and the guest's rights", async ({ guest }) => {
  await guest.goto("/privacy");
  await expect(guest.getByRole("heading", { name: "Who processes the data" })).toBeVisible();
  await expect(guest.getByText(/The personal data operator is/)).toBeVisible();
  await expect(guest.getByRole("heading", { name: "Your rights" })).toBeVisible();
});
