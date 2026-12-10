// Partners (docs/protocol.md «Партнёры»): two businesses become partners by an invite link and write offers;
// a guest of one takes a card at the other in one tap and gets the partner bonus with the first purchase.
// Each side sees only counts. The guest can hide the offers and bring them back in settings.
import { accrue, customerPanel, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan, stamps } from "../src/guest.ts";

test("a guest takes a card at a partner and gets the partner bonus with the first purchase", async ({ mock, staff, newStaff, guest }) => {
  const cafe = await mock.seedOwner(staff, { name: "Corner Cafe" });
  const bakeryOwner = await newStaff();
  const bakery = await mock.seedOwner(bakeryOwner, { name: "Sunny Bakery" });

  // The cafe invites the bakery; the bakery's Owner opens the link and accepts.
  await staff.goto("/partners");
  await staff.getByRole("button", { name: "Invite a partner" }).click();
  const link = staff.getByRole("region", { name: "Link for the partner" }).getByRole("textbox");
  await expect(link).toHaveValue(/\/partners\/accept\?token=/);
  await bakeryOwner.goto(await link.inputValue());
  await expect(bakeryOwner.getByText(/Corner Cafe invites you to become partners/)).toBeVisible();
  await bakeryOwner.getByRole("button", { name: "Accept" }).click();
  await expect(bakeryOwner.getByText("Corner Cafe is now your partner. Write an offer for their guests.")).toBeVisible();

  // The bakery offers +2 stamps with the first purchase; the cafe writes an offer without a bonus.
  const cafeAtBakery = bakeryOwner.getByRole("region", { name: "Corner Cafe" });
  await cafeAtBakery.getByRole("button", { name: "Write an offer" }).click();
  const bakeryForm = bakeryOwner.getByRole("form", { name: "Offer to the partner's guests" });
  await bakeryForm.getByLabel("Offer text").fill("Fresh croissants every morning");
  await bakeryForm.getByLabel("Address (optional)").fill("5 Lenina St.");
  await bakeryForm.getByRole("switch", { name: "Bonus with the first purchase" }).click();
  await bakeryForm.getByLabel("Amount").fill("2");
  await bakeryForm.getByRole("button", { name: "Save offer" }).click();
  await expect(cafeAtBakery.getByText("+2 stamps with the first purchase")).toBeVisible();

  await staff.reload();
  const bakeryAtCafe = staff.getByRole("region", { name: "Sunny Bakery" });
  await expect(bakeryAtCafe.getByText("Fresh croissants every morning")).toBeVisible();
  await bakeryAtCafe.getByRole("button", { name: "Write an offer" }).click();
  const cafeForm = staff.getByRole("form", { name: "Offer to the partner's guests" });
  await cafeForm.getByLabel("Offer text").fill("The best flat white in town");
  await cafeForm.getByRole("button", { name: "Save offer" }).click();
  await expect(bakeryAtCafe.getByRole("region", { name: "Your offer to their guests" }).getByText("The best flat white in town")).toBeVisible();

  // A guest of the cafe sees the bakery's offer and takes a card there in one tap: the welcome stamp.
  await scan(guest, cafe.registerCode);
  const offers = guest.getByRole("region", { name: "Partners" });
  await expect(offers.getByText("Sunny Bakery")).toBeVisible();
  await expect(offers.getByText("Fresh croissants every morning")).toBeVisible();
  await expect(offers.getByText("+2 stamps with your first purchase")).toBeVisible();
  await offers.getByRole("button", { name: "Get the card" }).click();
  await guest.waitForURL(`**/cards/${bakery.business.businessId}`);
  await expect(stamps(guest, 1)).toBeVisible();

  // At the bakery's counter the first accrual brings the partner bonus: 1 + 1 + 2.
  const { marker } = await scan(guest, bakery.registerCode);
  await openRegister(bakeryOwner, bakery.registerId);
  await openCustomer(bakeryOwner, marker);
  await accrue(bakeryOwner, 1);
  await expect(customerPanel(bakeryOwner, marker).getByText("+2 from a partner")).toBeVisible();
  await expect(stamps(guest, 4)).toBeVisible();

  // Each side sees only counts.
  await bakeryOwner.goto("/partners");
  await expect(bakeryOwner.getByRole("region", { name: "Corner Cafe" }).getByText("Came from the partner: 1, first purchase: 1")).toBeVisible();
  await staff.goto("/partners");
  await expect(staff.getByRole("region", { name: "Sunny Bakery" }).getByText("Your guests who took the partner's card: 1")).toBeVisible();

  // Back on the cafe card the offer opens the existing card; the guest hides the block and brings it back.
  await guest.goto(`/cards/${cafe.business.businessId}`);
  await expect(offers.getByRole("button", { name: "Open the card" })).toBeVisible();
  await offers.getByRole("button", { name: "Hide" }).click();
  await expect(guest.getByText("Partner offers are hidden. You can bring them back in settings.")).toBeVisible();
  await expect(offers).toHaveCount(0);
  await guest.goto("/settings");
  await guest.getByRole("button", { name: "Show partner offers" }).click();
  await expect(guest.getByText("Partner offers are back on your cards.")).toBeVisible();
  await guest.goto(`/cards/${cafe.business.businessId}`);
  await expect(offers.getByText("Sunny Bakery")).toBeVisible();
});
