// The free plan and the Trial (docs/protocol.md, «Тариф и пробный период»): the Trial unlocks
// Broadcasts for 14 days, then the free plan applies again.
import { expect, test } from "../src/fixtures.ts";
import { scan, turnOnNotifications } from "../src/guest.ts";

const day = 86400;

test("the Trial unlocks Broadcasts and they lock again after it ends", async ({ mock, staff, guest }) => {
  await mock.sdk.testSupport.setClock(0);
  const { registerCode } = await mock.seedOwner(staff);
  await scan(guest, registerCode);
  await turnOnNotifications(guest);

  await staff.goto("/broadcasts");
  await expect(staff.getByText(/Broadcasts are on the paid plan and in the Trial/)).toBeVisible();
  await expect(staff.getByRole("button", { name: "New broadcast 🔒" })).toBeDisabled();

  await staff.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Plan" }).click();
  await expect(staff.getByText("Free plan", { exact: true })).toBeVisible();
  await expect(staff.getByText("🔒 Broadcasts", { exact: true })).toBeVisible();
  await staff.getByRole("button", { name: "Start the 14-day Trial" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Start" }).click();
  await expect(staff.getByText(/Trial until .*: 14 days left/)).toBeVisible();
  await expect(staff.getByText("✓ Broadcasts", { exact: true })).toBeVisible();
  await expect(staff.getByText(/Trial: 14 days left\./)).toBeVisible();

  await staff.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Broadcasts" }).click();
  await staff.getByRole("link", { name: "New broadcast" }).click();
  await staff.getByLabel("Title").fill("Trial news");
  await staff.getByLabel("Text").fill("Try our cocoa");
  await staff.getByRole("button", { name: "Save draft" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();
  await staff.getByRole("button", { name: "Send" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Send" }).click();
  await expect(staff.getByText("Queued for 1 customer.")).toBeVisible();

  await mock.sdk.testSupport.setClock(15 * day);
  await staff.goto("/broadcasts");
  await expect(staff.getByText(/Broadcasts are on the paid plan and in the Trial/)).toBeVisible();
  await expect(staff.getByRole("button", { name: "New broadcast 🔒" })).toBeDisabled();
  await expect(staff.getByText(/Trial: .* left/)).toHaveCount(0);

  await staff.goto("/plan");
  await expect(staff.getByText(/The Trial ended on/)).toBeVisible();
  await expect(staff.getByText("🔒 Broadcasts", { exact: true })).toBeVisible();
  await expect(staff.getByRole("button", { name: "Start the 14-day Trial" })).toHaveCount(0);
});
