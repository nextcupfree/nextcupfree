// Bag codes (docs/protocol.md, «Коды в пакет»): the Owner prints one-time codes, a guest scans one from the
// bag and gets a Stamp without a Cashier, another guest cannot use it again, a cancelled batch stops working.
import { installCameraStub, showToCamera } from "../src/camera.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan, stamps } from "../src/guest.ts";
import { clipped, decodeQr, pdfPages, printedQrWidth } from "../src/print.ts";
import { guestUrl } from "../src/urls.ts";

test("a guest gets a Stamp with a printed code and the Owner cancels the rest", async ({ mock, staff, guest, newGuest }) => {
  const { business } = await mock.seedOwner(staff);
  await staff.goto("/bag-codes");
  await staff.getByLabel("How many to print").selectOption({ label: "1 sheet — 12 codes" });
  await staff.getByRole("button", { name: "Issue and print" }).click();
  await expect(staff.getByRole("heading", { name: "12 codes are ready" })).toBeVisible();

  // The codes as a phone reads them from the paper: all different.
  const first = await decodeQr(staff.getByRole("img", { name: "QR code 1", exact: true }));
  const second = await decodeQr(staff.getByRole("img", { name: "QR code 2", exact: true }));
  expect(first).toMatch(new RegExp(`^${guestUrl}/bag\\?code=\\w{16}$`));
  expect(second).not.toBe(first);

  // Leaving without printing asks first; after printing it does not.
  await staff.getByRole("link", { name: "Card imports" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(staff).toHaveURL(/\/bag-codes$/);
  await staff.evaluate(() => {
    window.print = () => undefined;
  });
  await staff.getByRole("button", { name: "Print", exact: true }).click();
  await staff.getByRole("button", { name: "Back to the list" }).click();
  const row = staff.getByRole("table", { name: "Code batches" }).getByRole("row").nth(1);
  await expect(row).toContainText("0 of 12");

  // A new guest: 1 welcome Stamp and 1 for the code; the code leaves the address.
  await guest.goto(first ?? "");
  await guest.waitForURL(`**/cards/${business.businessId}`);
  await expect(stamps(guest, 2)).toBeVisible();
  // The same guest scans it again: the same card, no new Stamp.
  await guest.goto(first ?? "");
  await guest.waitForURL(`**/cards/${business.businessId}`);
  await expect(stamps(guest, 2)).toBeVisible();

  const other = await newGuest();
  await other.goto(first ?? "");
  await expect(other.getByText("This code has already been used.")).toBeVisible();
  await expect(other).toHaveURL(`${guestUrl}/bag`);

  await staff.reload();
  await expect(row).toContainText("1 of 12");
  await row.getByRole("button", { name: "Cancel" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Cancel the batch" }).click();
  await expect(row).toContainText("Cancelled");
  await other.goto(second ?? "");
  await expect(other.getByText("The business has cancelled this code.")).toBeVisible();
});

test("the scanner inside the guest app takes a printed code", async ({ mock, staff, guest }) => {
  await installCameraStub(guest.context());
  const { business, registerCode } = await mock.seedOwner(staff);
  await staff.goto("/bag-codes");
  await staff.getByLabel("How many to print").selectOption({ label: "1 sheet — 12 codes" });
  await staff.getByRole("button", { name: "Issue and print" }).click();
  const code = await decodeQr(staff.getByRole("img", { name: "QR code 1", exact: true }));

  await scan(guest, registerCode);
  await guest.goto(`/cards/${business.businessId}`);
  await expect(stamps(guest, 1)).toBeVisible();
  await guest.getByRole("link", { name: "Scan a QR code" }).click();
  await expect(guest.locator("video")).toBeVisible();
  await showToCamera(guest, code ?? "");
  await guest.waitForURL(`**/cards/${business.businessId}`, { timeout: 10_000 });
  await expect(stamps(guest, 2)).toBeVisible();
});

test("every sheet of codes is one A4 page in every language with nothing cut off", async ({ mock, staff }) => {
  const name = "Bäckerei und Kaffeerösterei Zum Goldenen Löwen am Alten Marktplatz ".repeat(2).slice(0, 120).trim();
  await mock.seedOwner(staff, { name });
  await staff.goto("/bag-codes");
  await staff.getByLabel("How many to print").selectOption({ label: "3 sheets — 36 codes" });
  await staff.getByRole("button", { name: "Issue and print" }).click();
  for (const locale of ["ru", "en", "kk", "uz", "de"]) {
    await staff.getByRole("combobox", { name: "Print language" }).selectOption(locale);
    const pages = await pdfPages(staff);
    expect(pages, locale).toHaveLength(3);
    for (const page of pages) expect(Math.round(page.height), locale).toBeGreaterThanOrEqual(841);
    expect(await clipped(staff), locale).toEqual([]);
  }
  expect(await printedQrWidth(staff)).toBeGreaterThanOrEqual(28);
});
