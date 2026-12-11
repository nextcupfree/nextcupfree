// Program setup through the admin UI (roadmap "Admin app (MVP)"): welcome Stamps, carry-over, the
// pause between Accruals, the Asset pack, the fixed auto-restart, and the Program's Locations.
import { openCustomer, openRegister } from "../src/admin.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan, stamps } from "../src/guest.ts";
import { sdkOver } from "../src/request-fetch.ts";
import { adminUrl } from "../src/urls.ts";

test("the Owner's Program settings reach the guest card and the register", async ({ mock, staff, guest }) => {
  const { business, registerId, registerCode } = await mock.seedOwner(staff);
  await staff.goto(`/programs/${business.programId}`);
  const editor = staff.getByRole("form", { name: "Program" });
  await expect(editor.getByText("After the reward the card starts over.")).toBeVisible();
  await editor.getByLabel("Welcome stamps").fill("2");
  await editor.getByRole("switch", { name: "Carry-over" }).click();
  await editor.getByLabel("Pause between accruals, hours").fill("1");
  const packs = editor.getByRole("group", { name: "Stamp images" });
  await packs.locator("label", { hasText: "Pizza" }).click();
  await expect(packs.getByRole("radio", { name: "Pizza" })).toBeChecked();
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();

  await staff.reload();
  await expect(editor.getByLabel("Welcome stamps")).toHaveValue("2");
  await expect(editor.getByRole("switch", { name: "Carry-over" })).toBeChecked();
  await expect(editor.getByLabel("Pause between accruals, hours")).toHaveValue("1");

  // A new guest gets the welcome Stamps drawn with the chosen pack.
  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);
  await expect(stamps(guest, 2)).toBeVisible();
  // Pack images are inlined into the build: the filled cells carry the pizza picture (its cheese colour).
  const filled = await stamps(guest, 2)
    .locator("img.ncf-stamps__cell--filled")
    .evaluateAll((cells) => cells.map((cell) => decodeURIComponent((cell as HTMLImageElement).src)));
  expect(filled).toHaveLength(2);
  for (const src of filled) expect(src.toUpperCase()).toContain("F5C542");

  // One Accrual, then the pause refuses the next one until an hour has passed.
  await openCustomer(staff, marker);
  await staff.getByRole("button", { name: "Add 1", exact: true }).click();
  await expect(staff.getByText("1 stamp added")).toBeVisible();
  await expect(stamps(guest, 3)).toBeVisible();
  await staff.getByRole("button", { name: "Add 1", exact: true }).click();
  await expect(staff.getByText(/Next accrual in \d+ min\./)).toBeVisible();
  await mock.sdk.testSupport.setClock(61 * 60);
  await staff.getByRole("button", { name: "Add 1", exact: true }).click();
  await expect(stamps(guest, 4)).toBeVisible();
});

test("a Program restricted to one Location goes back to all Locations", async ({ mock, staff, newGuest }) => {
  const { business } = await mock.seedOwner(staff, { locations: 2, plan: { quotas: { "locations.max": 5, "registers.max": 5 } } });
  const [here, there] = business.locations;
  await staff.goto(`/programs/${business.programId}`);
  const editor = staff.getByRole("form", { name: "Program" });
  await editor.getByRole("radio", { name: "Chosen locations" }).click();
  await editor.locator(".ncf-scope__locations").getByRole("checkbox").nth(1).check();
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();

  // The Program applies only at the other Location now: a first scan here brings no welcome Stamp.
  const first = await newGuest();
  await scan(first, there?.registerCode ?? "");
  await expect(stamps(first, 1)).toBeVisible();
  const second = await newGuest();
  await scan(second, here?.registerCode ?? "");
  await expect(stamps(second, 0)).toBeVisible();

  await editor.getByRole("radio", { name: "All locations" }).click();
  await editor.getByRole("button", { name: "Save" }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();
  await expect(editor.getByRole("radio", { name: "All locations" })).toBeChecked();
  await staff.goto("/programs");
  await expect(staff.getByText(/All locations/)).toBeVisible();

  const third = await newGuest();
  await scan(third, here?.registerCode ?? "");
  await expect(stamps(third, 1)).toBeVisible();

  // "All locations" covers a Location opened afterwards, without editing the Program again.
  const owner = sdkOver(staff.context().request, adminUrl, "app");
  const opened = await owner.entities.create("location", { name: "New location" });
  const register = (await owner.entities.create("register", { locationId: opened.id, name: "New register" })) as { code: string };
  const fourth = await newGuest();
  await scan(fourth, register.code);
  await expect(stamps(fourth, 1)).toBeVisible();
});
