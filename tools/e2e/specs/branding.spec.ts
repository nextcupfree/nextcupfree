// Branding (docs/protocol.md, «Картинки и брендинг»): with the plan feature the Owner's logo, color
// and custom stamp image reach the guest card and the service mark goes; without it the card stays plain.
import { fileURLToPath } from "node:url";
import { expect, test } from "../src/fixtures.ts";
import { scan, stamps } from "../src/guest.ts";

const asset = (name: string) => fileURLToPath(new URL(`../assets/${name}`, import.meta.url));
const serviceMark = "Powered by nextcupfree";

test("a branded business shows its logo, color and stamp image instead of the service mark", async ({ mock, staff, guest }) => {
  const name = "Blue Cup";
  const { business, registerCode } = await mock.seedOwner(staff, { name, plan: { features: ["branding"] } });

  await staff.goto("/setup");
  const branding = staff.getByRole("region", { name: "Branding" });
  await branding.getByLabel("Upload logo").setInputFiles(asset("logo.png"));
  await expect(branding.getByRole("img", { name: "Logo" })).toHaveAttribute("src", /\/api\/v1\/images\//);
  const color = branding.getByRole("form", { name: "Brand color" });
  await color.getByLabel("Color code").fill("#1D4ED8");
  await color.getByRole("button", { name: "Save color" }).click();
  await expect(color.getByText("Saved.")).toBeVisible();

  await staff.goto(`/programs/${business.programId}`);
  const images = staff.getByRole("group", { name: "Your images" });
  await images.getByLabel("Upload: Filled stamp").setInputFiles(asset("stamp-filled.png"));
  await expect(images.getByRole("img", { name: "Filled stamp" })).toHaveAttribute("src", /\/api\/v1\/images\//);
  await staff.getByRole("button", { name: "Save", exact: true }).click();
  await expect(staff.getByText("Saved.")).toBeVisible();

  await scan(guest, registerCode);
  await expect(stamps(guest, 1)).toBeVisible();
  await expect(guest.locator(".ncf-card-page__logo")).toHaveAttribute("src", /\/api\/v1\/images\//);
  await expect(guest.locator('.ncf-stamps__cell[src*="/api/v1/images/"]')).toHaveCount(1);
  await expect(guest.getByText(serviceMark)).toHaveCount(0);
  await expect(guest).toHaveTitle(name);
});

test("a free business keeps the plain card and a locked branding section", async ({ mock, staff, guest }) => {
  const { registerCode } = await mock.seedOwner(staff, { name: "Plain Cup" });

  await staff.goto("/setup");
  const branding = staff.getByRole("region", { name: "Branding" });
  await expect(branding.getByText(/Available on a paid plan/)).toBeVisible();
  await expect(branding.getByLabel("Upload logo")).toBeDisabled();

  await scan(guest, registerCode);
  await expect(stamps(guest, 1)).toBeVisible();
  await expect(guest.getByText(serviceMark)).toBeVisible();
  await expect(guest.locator(".ncf-card-page__logo")).toHaveCount(0);
  await expect(guest.locator('.ncf-stamps__cell[src*="/api/v1/images/"]')).toHaveCount(0);
  await expect(guest).toHaveTitle("Plain Cup — nextcupfree");
});
