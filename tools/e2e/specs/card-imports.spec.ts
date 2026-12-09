// Card imports (docs/protocol.md, «Перенос карт»): the Owner uploads old cards from a CSV file, sends each
// guest a personal Claim link, the guest opens it and gets the Stamps on their card.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test } from "../src/fixtures.ts";
import { stamps } from "../src/guest.ts";

const asset = (name: string) => fileURLToPath(new URL(`../assets/${name}`, import.meta.url));

test("the Owner imports old cards and a guest claims one by link", async ({ mock, staff, guest }) => {
  const { business } = await mock.seedOwner(staff);
  await staff.goto("/card-imports");
  await expect(staff.getByRole("heading", { level: 1, name: "Card imports" })).toBeVisible();

  // A wrong row is marked and nothing can be sent.
  await staff.getByLabel("CSV file").setInputFiles(asset("card-imports-bad.csv"));
  const preview = staff.getByRole("table", { name: "Preview" });
  await expect(preview.getByRole("row")).toHaveCount(4);
  await expect(preview.getByRole("row").nth(3)).toContainText("Not a whole number");
  await expect(staff.getByRole("button", { name: "Import 3 cards" })).toBeDisabled();

  // The good file goes through; the result file carries the links.
  await staff.getByLabel("CSV file").setInputFiles(asset("card-imports.csv"));
  await expect(preview.getByRole("row")).toHaveCount(3);
  await staff.getByRole("button", { name: "Import 2 cards" }).click();
  await expect(staff.getByText(/Links are shown only now/)).toBeVisible();
  const download = staff.waitForEvent("download");
  await staff.getByRole("button", { name: "Download the file with links" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^card-imports-\d{4}-\d{2}-\d{2}\.csv$/);
  const bytes = await readFile((await file.path()) ?? "");
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
  const lines = bytes.subarray(3).toString("utf8").split("\r\n");
  expect(lines[0]).toBe("label;amount;link;expiresAt");
  const row = lines.find((line) => line.startsWith("Карта 101;4;"))?.split(";");
  const link = row?.[2] ?? "";
  expect(link).toMatch(/^http:\/\/localhost:4173\/claim\?token=/);

  // The guest opens the link: the card of the business with 4 Stamps, the token gone from the address.
  await guest.goto(link);
  await guest.waitForURL(`**/cards/${business.businessId}`);
  await expect(stamps(guest, 4)).toBeVisible();

  // The Owner sees the row claimed; the other one still waits.
  await staff.reload();
  const list = staff.getByRole("table", { name: "Card imports" });
  await expect(list.getByRole("row", { name: /Карта 101/ })).toContainText("Claimed");
  await expect(list.getByRole("row", { name: /Анна/ })).toContainText("Waiting");

  // Opening the same link again on the same phone opens the same card, without new Stamps.
  await guest.goto(link);
  await guest.waitForURL(`**/cards/${business.businessId}`);
  await expect(stamps(guest, 4)).toBeVisible();
});
