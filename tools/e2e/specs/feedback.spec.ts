// Feedback to the Owner (docs/protocol.md, «Отзывы владельцу»): after an accrual the guest rates the visit
// privately, next to the public review link; the Owner sees an unread counter and reads it on the Feedback page.
import { accrue, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan } from "../src/guest.ts";

test("a guest sends feedback after an accrual and the Owner reads it", async ({ mock, staff, guest }) => {
  const { registerId, registerCode } = await mock.seedOwner(staff);

  await staff.goto("/setup");
  const card = staff.getByRole("form", { name: "Guest card" });
  await card.getByLabel("Review link").fill("https://yandex.ru/maps/org/1");
  await card.getByRole("button", { name: "Save" }).click();
  await expect(card.getByText("Saved.")).toBeVisible();

  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);
  await openCustomer(staff, marker);
  await accrue(staff, 1);

  // The private form and the public review link come together.
  const form = guest.getByRole("form", { name: "Feedback to the owner" });
  await expect(form).toBeVisible();
  await expect(guest.getByRole("link", { name: "Leave a review on Yandex Maps" })).toBeVisible();
  await form.getByRole("radio", { name: "4 of 5" }).check();
  await form.getByLabel("Comment for the owner (optional)").fill("Tasty, but the queue was long");
  await form.getByRole("button", { name: "Send" }).click();
  await expect(guest.getByText("Thank you! Only the owner will read it.")).toBeVisible();
  await expect(guest.getByRole("link", { name: "Leave a review on Yandex Maps" })).toBeVisible();

  // The Owner sees one unread; opening it marks it read and the counter goes away.
  await staff.reload();
  const nav = staff.getByRole("navigation", { name: "Main navigation" });
  const feedback = nav.getByRole("link", { name: /^Feedback/ });
  await expect(feedback).toHaveAccessibleName("Feedback unread: 1");
  await feedback.click();
  await expect(staff.getByRole("heading", { level: 1, name: "Feedback" })).toBeVisible();
  await expect(staff.getByRole("img", { name: "4 of 5" })).toBeVisible();
  await expect(staff.getByText("New", { exact: true })).toBeVisible();
  await staff.getByRole("button", { name: new RegExp(marker) }).click();
  await expect(staff.getByText("Tasty, but the queue was long")).toBeVisible();
  await expect(staff.getByText("New", { exact: true })).toHaveCount(0);
  await expect(feedback).toHaveAccessibleName("Feedback");
});

test("a low rating with a reason reaches the list, is resolved and counted in the statistics", async ({ mock, staff, guest }) => {
  const { registerId, registerCode } = await mock.seedOwner(staff, { plan: { features: ["reports.builder"] } });
  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);
  await openCustomer(staff, marker);
  await accrue(staff, 1);

  const form = guest.getByRole("form", { name: "Feedback to the owner" });
  await form.getByRole("radio", { name: "2 of 5" }).check();
  await form.getByRole("group", { name: "What went wrong? (optional)" }).getByRole("button", { name: "Speed" }).click();
  await form.getByRole("button", { name: "Send" }).click();
  await expect(guest.getByText("Thank you! Only the owner will read it.")).toBeVisible();

  // The list filtered by low ratings shows the reason and who served the guest.
  await staff.goto("/feedback?rating=low&status=open");
  const item = staff.getByRole("article");
  await expect(item.getByRole("list", { name: "Reasons" })).toHaveText("Speed");
  await expect(item.getByText(/^Served by: /)).toBeVisible();
  await item.getByRole("button", { name: new RegExp(marker) }).click();
  await item.getByLabel("Note").fill("Called the guest");
  await item.getByRole("button", { name: "Save note" }).click();
  await expect(item.getByRole("button", { name: "Remove note" })).toBeVisible();
  await item.getByRole("button", { name: "Mark resolved" }).click();
  await expect(item.getByText("Resolved", { exact: true })).toBeVisible();
  await staff.reload();
  await expect(staff.getByText("No feedback matches these filters.")).toBeVisible();

  await staff.getByRole("link", { name: "Statistics" }).last().click();
  await expect(staff.getByRole("heading", { level: 1, name: "Feedback statistics" })).toBeVisible();
  await expect(staff.getByRole("region", { name: "Summary" }).getByText("2.0")).toBeVisible();
  await expect(staff.getByRole("region", { name: "Reasons" }).getByRole("list", { name: "Complaints" })).toContainText("Speed");
  const low = staff.getByRole("region", { name: "Low ratings" });
  await expect(low.getByRole("definition")).toHaveText(["1", "1", "0"]);
  await expect(staff.getByRole("region", { name: "By location" }).getByRole("table")).toContainText("few ratings");
  await staff.getByRole("region", { name: "By cashier" }).getByRole("table").getByRole("link").click();
  await expect(staff.getByRole("article")).toBeVisible();
});

test("a free plan has the statistics without the comparison of locations and cashiers", async ({ mock, staff }) => {
  await mock.seedOwner(staff);
  await staff.goto("/feedback/stats");
  await expect(staff.getByRole("region", { name: "Summary" }).getByText("Average rating")).toBeVisible();
  for (const name of ["By location", "By cashier"]) {
    await expect(staff.getByRole("region", { name }).getByText(/available on a paid plan/)).toBeVisible();
  }
  await expect(staff.getByLabel(/^Location/)).toBeDisabled();
});
