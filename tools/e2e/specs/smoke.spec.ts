// Both production builds start, render and run without console errors (CSP violations included).
import { collectErrors, expect, test } from "../src/fixtures.ts";

test("the guest app renders My cards", async ({ guest }) => {
  const errors = collectErrors(guest);
  await guest.goto("/");
  await expect(guest.getByRole("heading", { name: "My cards" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("the admin app renders the sign-in page", async ({ staff }) => {
  const errors = collectErrors(staff);
  await staff.goto("/sign-in");
  await expect(staff.getByRole("heading", { name: "Staff sign-in" })).toBeVisible();
  expect(errors).toEqual([]);
});
