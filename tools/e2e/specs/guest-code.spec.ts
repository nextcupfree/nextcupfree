// Guest code lookup by camera and by manual entry, its fallback (roadmap "Admin app (MVP)").
import { customerPanel, openRegister } from "../src/admin.ts";
import { clearCamera, installCameraStub, showToCamera } from "../src/camera.ts";
import { expect, test } from "../src/fixtures.ts";
import { scan } from "../src/guest.ts";

test("staff opens a Customer by the Guest code typed by hand", async ({ mock, staff, guest }) => {
  const { registerId, registerCode } = await mock.seedOwner(staff);
  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);

  // The guest shows the code; the QR has no text, so read the code the app received.
  const codeResponse = guest.waitForResponse((response) => response.url().endsWith("/api/v1/guest/code") && response.ok());
  await guest.getByRole("button", { name: "Show my code" }).click();
  const { code } = (await (await codeResponse).json()) as { code: string };
  await expect(guest.getByRole("img", { name: /code/i })).toBeVisible();

  await staff.getByRole("button", { name: "Guest code" }).click();
  const lookup = staff.getByRole("region", { name: "Find a customer by Guest code" });
  await lookup.getByLabel("Or enter the code by hand").fill(code);
  await lookup.getByRole("button", { name: "Find" }).click();
  await expect(customerPanel(staff, marker)).toBeVisible();
});

test("an unknown Guest code is explained", async ({ mock, staff }) => {
  const { registerId } = await mock.seedOwner(staff);
  await openRegister(staff, registerId);
  await staff.getByRole("button", { name: "Guest code" }).click();
  const lookup = staff.getByRole("region", { name: "Find a customer by Guest code" });
  await lookup.getByLabel("Or enter the code by hand").fill("no-such-code");
  await lookup.getByRole("button", { name: "Find" }).click();
  await expect(lookup.getByText("Code not found or expired — ask the guest to refresh it.")).toBeVisible();
});

test("staff opens a Customer by the Guest code shown to the camera", async ({ mock, staff, guest }) => {
  await installCameraStub(staff.context());
  await staff.context().grantPermissions(["camera"]);
  const { registerId, registerCode } = await mock.seedOwner(staff);
  await openRegister(staff, registerId);
  const { marker } = await scan(guest, registerCode);

  const codeResponse = guest.waitForResponse((response) => response.url().endsWith("/api/v1/guest/code") && response.ok());
  await guest.getByRole("button", { name: "Show my code" }).click();
  const { code } = (await (await codeResponse).json()) as { code: string };

  await staff.getByRole("button", { name: "Guest code" }).click();
  const lookup = staff.getByRole("region", { name: "Find a customer by Guest code" });
  await expect(lookup.locator("video")).toBeVisible();
  await showToCamera(staff, code);
  await expect(customerPanel(staff, marker)).toBeVisible();

  // The manual field still works after the camera: an unknown code is explained.
  // The old code must be out of sight, or the camera finds the guest again and closes the lookup.
  await clearCamera(staff);
  await staff.getByRole("button", { name: "Guest code" }).click();
  await lookup.getByLabel("Or enter the code by hand").fill("no-such-code");
  await lookup.getByRole("button", { name: "Find" }).click();
  await expect(lookup.getByText("Code not found or expired — ask the guest to refresh it.")).toBeVisible();
});
