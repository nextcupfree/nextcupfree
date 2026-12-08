// Guest card attrs (docs/protocol.md, «Атрибуты карты гостя»): promo banner and the review prompt after an Accrual.
import { accrue, customerStamps, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan, stamps } from "../src/guest.ts";

test("the guest sees the promo banner and is asked for a review once after an accrual", async ({ mock, staff, guest }) => {
  const { registerId, registerCode } = await mock.seedOwner(staff);

  await staff.goto("/setup");
  const form = staff.getByRole("form", { name: "Guest card" });
  await form.getByLabel("Promo text").fill("Cocoa half price");
  await form.getByLabel("Promo link").fill("https://example.com/menu");
  await form.getByLabel("Review link").fill("https://yandex.ru/maps/org/1");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form.getByText("Saved.")).toBeVisible();

  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);
  const banner = guest.getByRole("link", { name: "Cocoa half price" });
  await expect(banner).toBeVisible();
  await expect(banner).toHaveAttribute("href", "https://example.com/menu");
  await expect(banner).toHaveAttribute("rel", "noopener noreferrer");
  const review = guest.getByRole("link", { name: "Leave a review on Yandex Maps" });
  await expect(review).toHaveCount(0);

  await openCustomer(staff, marker);
  await accrue(staff, 1);
  await expect(stamps(guest, 2)).toBeVisible();
  await expect(review).toBeVisible();
  await expect(review).toHaveAttribute("href", "https://yandex.ru/maps/org/1");
  await guest.getByRole("button", { name: "Close" }).click();
  await expect(review).toHaveCount(0);

  await guest.reload();
  await expect(banner).toBeVisible();
  await accrue(staff, 1);
  await expect(customerStamps(staff, marker, 3)).toBeVisible();
  await expect(stamps(guest, 3)).toBeVisible();
  await expect(review).toHaveCount(0);
});
