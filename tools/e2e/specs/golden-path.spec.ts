// Scan → Accrual → Push-ready → Redemption → Redemption confirmation, through the UI of
// both apps (docs/architecture.md, "Тесты"). Only the sign-up email token is read from the mock.
import { accrue, customerStamps, expectCheckEmail, openCustomer, openRegister, redeemButton } from "../src/admin.ts";
import { expect, test, testEmail } from "../src/fixtures.ts";
import { scan, stamps, tapNewestNotification, turnOnNotifications } from "../src/guest.ts";

const reward = "Free coffee";

test("an Owner sets up a Business and a guest collects and redeems a Reward", async ({ mock, staff, guest }) => {
  // Business sign-up by email link.
  const email = testEmail("owner");
  await staff.goto("/sign-up");
  await staff.getByLabel("Owner's email").fill(email);
  await staff.getByLabel("Business name").fill("Corner Coffee");
  await staff.getByRole("button", { name: "Sign up" }).click();
  await expectCheckEmail(staff);
  await staff.goto(`/sign-in?token=${await mock.emailToken(email, "sign-up")}`);
  await staff.waitForURL("**/quick-start");
  await staff.getByRole("link", { name: "Set up by hand" }).click();
  await staff.waitForURL("**/setup");

  // Location, Register and its printable QR code.
  const addLocation = staff.getByRole("form", { name: "Add location" });
  await addLocation.getByLabel("Location name").fill("Main street");
  await addLocation.getByLabel("Address").fill("Main street 1");
  await addLocation.getByRole("button", { name: "Add location" }).click();
  const addRegister = staff.getByRole("form", { name: "Add register" });
  await addRegister.getByLabel("Register name").fill("Till 1");
  await addRegister.getByRole("button", { name: "Add register" }).click();
  const codeText = await staff.getByText(/^Register code: /).textContent();
  const registerCode = codeText?.replace("Register code: ", "").trim() ?? "";
  expect(registerCode).not.toBe("");

  await staff.getByRole("link", { name: "Print QR" }).click();
  await staff.waitForURL(/\/registers\/[^/]+\/print$/);
  const registerId = staff.url().split("/").at(-2) ?? "";
  await expect(staff.getByRole("img", { name: "QR code of the register “Till 1”" })).toBeVisible();
  await expect(staff.getByText(`localhost:4173/q/${registerCode}`)).toBeVisible();

  // Program with the default limits: Reward at 6 Stamps, 1 welcome Stamp, at most 3 per accrual, 5 per 24 h.
  await staff.goto("/programs/new");
  await staff.getByLabel("Reward", { exact: true }).fill(reward);
  await staff.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByRole("form", { name: "Program" })).toBeVisible();
  await expect(staff.getByText("Saved.")).toBeVisible();
  await expect(staff.getByLabel("Reward", { exact: true })).toHaveValue(reward);

  await openRegister(staff, registerId);

  // The guest scans: the card opens with the welcome Stamp; notifications on with Marketing consent.
  const { businessId, marker } = await scan(guest, registerCode);
  await expect(stamps(guest, 1)).toBeVisible();
  await turnOnNotifications(guest);

  // The Scan shows up live; the Cashier accrues up to the Reward cost.
  await expect(staff.getByRole("button", { name: `Open the card of ${marker}` })).toBeVisible();
  await expect(staff.getByText("🔔 notifications on")).toBeVisible();
  await openCustomer(staff, marker);
  await expect(customerStamps(staff, marker, 1)).toBeVisible();
  await accrue(staff, 3);
  await expect(customerStamps(staff, marker, 4)).toBeVisible();
  await accrue(staff, 2);
  await expect(customerStamps(staff, marker, 6)).toBeVisible();
  await expect(stamps(guest, 6)).toBeVisible();

  // Redemption: the guest confirms by tapping the notification.
  await redeemButton(staff, reward).click();
  await expect(staff.getByText("Waiting for the guest to confirm…")).toBeVisible();
  await tapNewestNotification(guest);
  await expect(guest.getByText(`Redemption confirmed: “${reward}”. Show this screen to the cashier.`)).toBeVisible();
  await expect(staff.getByText(`✅ Confirmed — hand over “${reward}”.`)).toBeVisible();

  // The card starts over.
  await guest.goto(`/cards/${businessId}`);
  await expect(stamps(guest, 0)).toBeVisible();

  // Every step is in the Operation log.
  await staff.goto("/operations");
  const log = staff.getByRole("table");
  await expect(log.getByRole("cell", { name: "Welcome", exact: true })).toHaveCount(1);
  await expect(log.getByRole("cell", { name: "Accrual", exact: true })).toHaveCount(2);
  await expect(log.getByRole("cell", { name: "Redemption", exact: true })).toHaveCount(1);
});
