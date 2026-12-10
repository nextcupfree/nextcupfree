// Surveys (docs/protocol.md «Опросы»): the Owner starts a survey with a reward; the guest answers it after an
// accrual and gets the reward with the next one; the Owner reads the results and invites other guests by push.
import { accrue, customerPanel, openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan, stamps, tapNewestNotification, turnOnNotifications } from "../src/guest.ts";

/** Seconds since local midnight of `at` in Moscow. */
function moscowSeconds(at: Date): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return part("hour") * 3600 + part("minute") * 60 + part("second");
}

test("the guest answers a survey, gets its reward and the Owner invites another guest by push", async ({ mock, staff, guest, newGuest }) => {
  // Noon in Moscow: the invitation is not held by quiet hours.
  const { now } = await mock.sdk.testSupport.setClock(0);
  await mock.sdk.testSupport.setClock((12 * 3600 - moscowSeconds(new Date(now)) + 86400) % 86400);
  const { registerId, registerCode } = await mock.seedOwner(staff, { plan: { features: ["surveys", "broadcasts"] } });

  // The Owner writes the survey with a reward of one stamp and starts it.
  await staff.goto("/surveys");
  await staff.getByRole("link", { name: "New survey" }).click();
  await staff.getByLabel("Title").fill("How are we doing?");
  const question = (n: number) => staff.getByRole("group", { name: `Question ${n}` });
  await question(1).getByLabel("Question text").fill("Rate the coffee");
  await staff.getByRole("button", { name: "Add question" }).click();
  await question(2).getByLabel("Question text").fill("What do you order most?");
  await question(2).getByLabel("Answer type").selectOption("single");
  await question(2).getByLabel("Option 1").fill("Cappuccino");
  await question(2).getByLabel("Option 2").fill("Latte");
  await staff.getByRole("button", { name: "Add question" }).click();
  await question(3).getByLabel("Question text").fill("What should we add to the menu?");
  await question(3).getByLabel("Answer type").selectOption("text");
  await question(3).getByRole("switch", { name: "Answer required" }).click();
  await staff.getByRole("switch", { name: "Reward for answers" }).click();
  await staff.getByLabel("Amount").fill("1");
  await staff.getByRole("button", { name: "Save draft" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();
  const surveyId = new URL(staff.url()).pathname.split("/")[2] ?? "";
  await staff.getByRole("button", { name: "Start survey" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Start" }).click();
  await expect(staff.getByText("Active", { exact: true })).toBeVisible();

  // The guest scans; after the cashier's accrual the survey opens by itself.
  const { marker } = await scan(guest, registerCode);
  await turnOnNotifications(guest);
  await openRegister(staff, registerId);
  await openCustomer(staff, marker);
  await accrue(staff, 1);
  const prompt = guest.getByRole("dialog", { name: "How are we doing?" });
  await expect(prompt).toBeVisible();
  await expect(prompt.getByText(/For your answers: \+1 stamp with your next purchase/)).toBeVisible();
  await prompt.getByRole("button", { name: "5 of 5" }).click();
  await prompt.getByRole("button", { name: "Next" }).click();
  await prompt.getByRole("radio", { name: "Latte" }).check();
  await prompt.getByRole("button", { name: "Next" }).click();
  await prompt.getByRole("textbox").fill("Cheesecakes");
  await prompt.getByRole("button", { name: "Send" }).click();
  await expect(prompt.getByText("Thank you!")).toBeVisible();
  await prompt.getByRole("button", { name: "Done" }).click();
  await expect(guest.getByText(/With your next purchase: \+1 stamp for the survey/)).toBeVisible();
  await expect(guest.getByRole("button", { name: "Take the survey" })).toHaveCount(0);

  // The next accrual writes the reward.
  await accrue(staff, 1);
  await expect(customerPanel(staff, marker).getByText("+1 for a survey")).toBeVisible();
  // Welcome 1 + 1 + 1 + the reward 1.
  await expect(stamps(guest, 4)).toBeVisible();
  await expect(guest.getByText(/for the survey/)).toHaveCount(0);

  // The Owner reads the results.
  await staff.goto(`/surveys/${surveyId}/results`);
  await expect(staff.getByText("1 response")).toBeVisible();
  await expect(staff.getByRole("region", { name: "What do you order most?" }).getByText("Latte — 1 (100%)")).toBeVisible();
  await expect(staff.getByText("Cheesecakes")).toBeVisible();

  // A Survey invitation goes only to the guest who has not answered; the tap opens the survey.
  const other = await newGuest();
  await scan(other, registerCode);
  await turnOnNotifications(other);
  await staff.getByRole("link", { name: "Invite by push" }).click();
  await expect(staff.getByLabel("Survey")).toHaveValue(surveyId);
  await expect(staff.getByLabel("Title")).toHaveValue("How are we doing?");
  await staff.getByRole("button", { name: "Save draft" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();
  await staff.getByRole("button", { name: "Send" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Send" }).click();
  await expect(staff.getByText("Queued for 1 customer.")).toBeVisible();
  await expect.poll(async () => (await mock.notifications()).filter((n) => n.payload.kind === "broadcast").length).toBe(1);
  await tapNewestNotification(other, /\/cards\//);
  await expect(other.getByRole("dialog", { name: "How are we doing?" })).toBeVisible();
});
