// Online plan payment (docs/protocol.md, «Оплата тарифа»): the Owner pays for a Plan offer on the
// mock's simulated checkout page and comes back to `/plan` with the outcome.
import { expect, test } from "../src/fixtures.ts";

const monthButton = /^Pay for a month — 990\s₽$/;

test("a paid month opens the paid plan at once", { tag: "@mock-only" }, async ({ mock, staff }) => {
  await mock.sdk.testSupport.setClock(0);
  await mock.seedOwner(staff);

  await staff.goto("/plan");
  await expect(staff.getByText("Free plan", { exact: true })).toBeVisible();
  await expect(staff.getByText("🔒 Broadcasts", { exact: true })).toBeVisible();
  await staff.getByRole("button", { name: monthButton }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Go to payment" }).click();

  await expect(staff).toHaveURL(/\/_dev\/checkout\/pay_/);
  await staff.getByRole("button", { name: "Оплатить" }).click();

  await expect(staff).toHaveURL(/\/plan(\?|$)/);
  await expect(staff.getByText(/Payment received\. Paid plan until/)).toBeVisible();
  await expect(staff.getByText(/^Paid plan until /)).toBeVisible();
  await expect(staff.getByText("✓ Broadcasts", { exact: true })).toBeVisible();
  await expect(staff.getByRole("button", { name: /^Extend by a month — 990\s₽$/ })).toBeVisible();
  await expect(staff).not.toHaveURL(/payment=/);
  const history = staff.getByRole("region", { name: "Payments" });
  await expect(history.getByRole("cell", { name: "Paid", exact: true })).toBeVisible();
});

test("a declined payment changes nothing", { tag: "@mock-only" }, async ({ mock, staff }) => {
  await mock.sdk.testSupport.setClock(0);
  await mock.seedOwner(staff);

  await staff.goto("/plan");
  await staff.getByRole("button", { name: monthButton }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Go to payment" }).click();
  await expect(staff).toHaveURL(/\/_dev\/checkout\/pay_/);
  await staff.getByRole("button", { name: "Отказаться" }).click();

  await expect(staff.getByText("The payment did not go through; no money was taken.")).toBeVisible();
  await expect(staff.getByText("Free plan", { exact: true })).toBeVisible();
  await expect(staff.getByText("🔒 Broadcasts", { exact: true })).toBeVisible();
  await expect(staff.getByRole("button", { name: monthButton })).toBeVisible();
  const history = staff.getByRole("region", { name: "Payments" });
  await expect(history.getByRole("cell", { name: "Not paid", exact: true })).toBeVisible();
});
