// Paid reports (docs/protocol.md, «Язык отчётов», «Выгрузка», «Сохранённые отчёты»): breakdowns by Location,
// the report builder, Saved reports and the CSV export.
import { readFile } from "node:fs/promises";
import { expect, test } from "../src/fixtures.ts";
import { scan } from "../src/guest.ts";
import { sdkOver } from "../src/request-fetch.ts";
import { adminUrl } from "../src/urls.ts";

test("the Owner builds, saves, edits, deletes and exports a report", async ({ mock, staff, guest, newGuest }) => {
  const { business } = await mock.seedOwner(staff, { locations: 2, plan: { features: ["reports.builder", "export"] } });
  const [first, second] = business.locations;
  if (!first || !second) throw new Error("the mock seeded fewer than two Locations");
  // Default Register names are not part of the protocol: name them here.
  const owner = sdkOver(staff.context().request, adminUrl, "app");
  await owner.entities.update("register", first.registerId, { name: "Register 1" });
  await owner.entities.update("register", second.registerId, { name: "Register 2" });
  await scan(guest, first.registerCode);
  await scan(await newGuest(), second.registerCode);

  await staff.goto("/reports");
  await expect(staff.getByRole("heading", { level: 1, name: "Statistics" })).toBeVisible();
  const byLocation = staff.getByRole("region", { name: "Visits by location", exact: true });
  await expect(byLocation.getByRole("rowheader", { name: "Location 1" })).toHaveCount(1);
  await expect(byLocation.getByRole("rowheader", { name: "Location 2" })).toHaveCount(1);

  // Build "Visits by Register" and save it.
  await staff.getByRole("link", { name: "Report builder" }).click();
  await expect(staff.getByRole("heading", { level: 1, name: "New report" })).toBeVisible();
  await staff.getByLabel("Title").fill("Кассы");
  await staff.getByLabel("Data", { exact: true }).selectOption({ label: "Visits" });
  await staff.getByLabel("Breakdown").selectOption({ label: "Register" });
  await expect(staff.getByRole("radio", { name: "Bars" })).toBeChecked();
  await staff.getByRole("button", { name: "Show" }).click();
  const preview = staff.getByRole("region", { name: "Preview" });
  await expect(preview.getByRole("rowheader", { name: "Register 1" })).toHaveCount(1);
  await expect(preview.getByRole("rowheader", { name: "Register 2" })).toHaveCount(1);
  await staff.getByRole("button", { name: "Save" }).click();

  await expect(staff).toHaveURL(/\/reports$/);
  const saved = staff.getByRole("region", { name: "Saved reports" });
  const mine = saved.getByRole("region", { name: "Кассы", exact: true });
  await expect(mine.getByRole("rowheader", { name: "Register 2" })).toHaveCount(1);

  // Edit the title and the period.
  await mine.getByRole("link", { name: "Edit" }).click();
  await expect(staff.getByRole("heading", { level: 1, name: "Edit report" })).toBeVisible();
  await expect(staff.getByLabel("Title")).toHaveValue("Кассы");
  await staff.getByLabel("Title").fill("Кассы за 90 дней");
  await staff.getByLabel("Period").selectOption({ label: "90 days" });
  await staff.getByRole("button", { name: "Save" }).click();
  await expect(staff).toHaveURL(/\/reports$/);
  const edited = saved.getByRole("region", { name: "Кассы за 90 дней", exact: true });
  await expect(edited.getByRole("rowheader", { name: "Register 1" })).toHaveCount(1);
  await expect(mine).toHaveCount(0);

  // Delete it.
  await edited.getByRole("button", { name: "Delete" }).click();
  await staff.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
  await expect(edited).toHaveCount(0);
  await expect(saved.getByText(/No saved reports yet/)).toBeVisible();

  // Export the Scans in Russian: semicolons, BOM, one row per Scan.
  await staff.getByRole("combobox", { name: "Language" }).selectOption({ label: "Русский" });
  await staff.getByRole("link", { name: "Конструктор отчётов" }).click();
  await expect(staff.getByRole("heading", { level: 1, name: "Новый отчёт" })).toBeVisible();
  await staff.getByLabel("Данные", { exact: true }).selectOption({ label: "Визиты" });
  const download = staff.waitForEvent("download");
  await staff.getByRole("button", { name: "Выгрузить строки (CSV)" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^nextcupfree-scans-\d{4}-\d{2}-\d{2}\.csv$/);
  const bytes = await readFile((await file.path()) ?? "");
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const lines = bytes.subarray(3).toString("utf8").split("\r\n");
  expect(lines[0]).toBe("id;customerId;registerId;locationId;createdAt");
  expect(lines.slice(1).filter(Boolean)).toHaveLength(2);
  expect(lines[lines.length - 1]).toBe("");
});
