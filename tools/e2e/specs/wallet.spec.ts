// Wallet passes (roadmap "Reach and ecosystem"): Location coordinates, the simulated Google Wallet
// save page, service updates after an accrual, the Apple pass with locations, the cashier lookup
// by Pass code and voiding on data deletion (docs/protocol.md «Карты в Wallet»).
import { accrue, customerPanel, openCustomer, openCustomerId, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan } from "../src/guest.ts";
import { guestUrl } from "../src/urls.ts";
import { readApplePass } from "../src/wallet.ts";

test("a guest keeps the card in Wallet and the cashier finds them by its code", { tag: "@mock-only" }, async ({ mock, staff, guest }) => {
  const { business, registerId, registerCode } = await mock.seedOwner(staff);

  // 1. The Owner sets the Location coordinates, copied from a map.
  await staff.goto("/setup");
  const location = staff.getByRole("region", { name: "Location 1" });
  await location.getByRole("button", { name: "Edit" }).click();
  await location.getByLabel("Coordinates").fill("55.755864, 37.617698");
  await location.getByRole("button", { name: "Save" }).click();
  await expect(location.getByText("55.755864, 37.617698")).toBeVisible();

  // 2. The guest (Android) adds the card to Google Wallet and saves it on the simulated page.
  const { marker } = await scan(guest, registerCode);
  const cardUrl = guest.url();
  await guest.getByRole("button", { name: "Add to Google Wallet" }).click();
  await guest.waitForURL(/\/_dev\/wallet\/google\//);
  await guest.getByRole("button", { name: "Сохранить" }).click();
  await expect(guest.getByText("Карта сохранена.")).toBeVisible();

  // 3. An accrual updates the saved Google pass with the new balance (1 welcome + 2).
  await openRegister(staff, registerId);
  await openCustomer(staff, marker);
  const customerId = openCustomerId(staff);
  await accrue(staff, 2);
  await expect
    .poll(async () => {
      const { items } = await mock.sdk.testSupport.walletUpdates({ customerId });
      return items.find((u) => u.provider === "google" && u.kind === "object" && u.balance?.["stamps"] === 3)?.state;
    })
    .toBe("active");

  // 4. The Apple pass of the same card lists the Location with its coordinates.
  await guest.goto(cardUrl);
  // The phone is Android, so the app shows no Apple button: call `createWalletPass` from the page (its cookie and origin).
  const link = await guest.evaluate(
    async ({ customerId, programId }) => {
      const response = await fetch(`/api/v1/guest/customers/${customerId}/wallet-passes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
        body: JSON.stringify({ programId, provider: "apple" }),
      });
      return (await response.json()) as { url: string };
    },
    { customerId, programId: business.programId },
  );
  const pass = await readApplePass(guest.context().request, guestUrl, link.url);
  expect(pass.locations?.map(({ latitude, longitude }) => ({ latitude, longitude }))).toEqual([{ latitude: 55.755864, longitude: 37.617698 }]);
  const passCode = pass.barcodes?.[0]?.message ?? "";
  expect(passCode).toMatch(/^[0-9a-z]{26}$/i);

  // 5. The cashier finds the guest by the Pass code typed by hand.
  await openRegister(staff, registerId);
  await expect(customerPanel(staff, marker)).toBeHidden();
  await staff.getByRole("button", { name: "Guest code" }).click();
  const lookup = staff.getByRole("region", { name: "Find a customer by Guest code" });
  await lookup.getByLabel("Or enter the code by hand").fill(passCode);
  await lookup.getByRole("button", { name: "Find" }).click();
  await expect(customerPanel(staff, marker)).toBeVisible();

  // 6. After the guest deletes their data the Pass code no longer works.
  await guest.goto("/settings");
  await guest.getByRole("button", { name: "Delete my data" }).click();
  await guest.getByRole("button", { name: "Yes, delete" }).click();
  await guest.waitForURL(/\/$/);
  await staff.getByRole("button", { name: "Guest code" }).click();
  const again = staff.getByRole("region", { name: "Find a customer by Guest code" });
  await again.getByLabel("Or enter the code by hand").fill(passCode);
  await again.getByRole("button", { name: "Find" }).click();
  await expect(again.getByText("Code not found or expired — ask the guest to refresh it.")).toBeVisible();
});
