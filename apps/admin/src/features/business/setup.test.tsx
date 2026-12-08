import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { business, errorBody, fakeServer, location, ownerSession, register, renderApp, type Handler } from "../../test-utils.tsx";

function setupServer(extra: Record<string, Handler> = {}, data = { locations: [location()], registers: [register()] }) {
  return fakeServer({
    "GET /entities/location": () => ({ body: { items: data.locations } }),
    "GET /entities/register": () => ({ body: { items: data.registers } }),
    ...extra,
  });
}

async function openSetup(server: ReturnType<typeof setupServer>) {
  const view = renderApp({ route: "/setup", session: ownerSession(), server });
  await screen.findByRole("form", { name: "Add location" });
  return view;
}

const dialog = () => screen.getByRole("dialog");

describe("SetupPage", () => {
  it("has the guest card form for the Owner", async () => {
    await openSetup(setupServer());
    expect(screen.getByRole("form", { name: "Guest card" })).toBeTruthy();
  });

  it("renames the Business and shows the new name in the header", async () => {
    const server = setupServer({ "PATCH /entities/business/bus_1": () => ({ body: { ...business, name: "Кофейня B" } }) });
    await openSetup(server);
    const form = screen.getByRole("form", { name: "Business" });
    const field = within(form).getByLabelText("Name");
    await userEvent.clear(field);
    await userEvent.type(field, " Кофейня B ");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved.")).toBeTruthy();
    expect(server.find("PATCH /entities/business/bus_1")[0]?.body).toEqual({ name: "Кофейня B" });
    expect(screen.getAllByText("Кофейня B").length).toBeGreaterThan(0);
  });

  it("creates a Location with name and address", async () => {
    const server = setupServer(
      { "POST /entities/location": () => ({ status: 201, body: location({ id: "loc_2", name: "Мира, 5", address: "пр. Мира, 5" }) }) },
      { locations: [], registers: [] },
    );
    await openSetup(server);
    expect(screen.getByText(/Add your first location/)).toBeTruthy();
    const form = screen.getByRole("form", { name: "Add location" });
    await userEvent.type(within(form).getByLabelText("Location name"), " Мира, 5 ");
    await userEvent.type(within(form).getByLabelText("Address"), "пр. Мира, 5");
    await userEvent.click(within(form).getByRole("button", { name: "Add location" }));
    expect(await screen.findByRole("region", { name: "Мира, 5" })).toBeTruthy();
    expect(server.find("POST /entities/location")[0]?.body).toEqual({ name: "Мира, 5", address: "пр. Мира, 5" });
  });

  it("locks Add location at the plan quota (1/1)", async () => {
    await openSetup(setupServer());
    const form = screen.getByRole("form", { name: "Add location" });
    expect((within(form).getByRole("button", { name: "Add location" }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(form).getByText("🔒 Plan limit: 1")).toBeTruthy();
  });

  it("explains QUOTA_EXCEEDED from the server", async () => {
    const server = setupServer({ "POST /entities/register": () => ({ status: 403, body: errorBody("QUOTA_EXCEEDED", { quota: "registers.max", limit: 2 }) }) });
    await openSetup(server);
    const form = screen.getByRole("form", { name: "Add register" });
    await userEvent.type(within(form).getByLabelText("Register name"), "Касса 2");
    await userEvent.click(within(form).getByRole("button", { name: "Add register" }));
    expect(await screen.findByText("The plan limit is reached (2).")).toBeTruthy();
    expect(server.find("POST /entities/register")[0]?.body).toEqual({ locationId: "loc_1", name: "Касса 2" });
  });

  it("highlights the field named by VALIDATION_FAILED", async () => {
    const server = setupServer({ "PATCH /entities/location/loc_1": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "address" }) }) });
    await openSetup(server);
    const card = screen.getByRole("region", { name: "Ленина, 1" });
    await userEvent.click(within(card).getByRole("button", { name: "Edit" }));
    await userEvent.click(within(card).getByRole("button", { name: "Save" }));
    expect(await within(card).findByText("Check this field.")).toBeTruthy();
    expect(within(card).getByLabelText("Address").getAttribute("aria-invalid")).toBe("true");
  });

  it("renames a Register", async () => {
    const server = setupServer({ "PATCH /entities/register/reg_1": () => ({ body: register({ name: "Бар" }) }) });
    await openSetup(server);
    const row = screen.getByRole("listitem", { name: "Касса 1" });
    await userEvent.click(within(row).getByRole("button", { name: "Rename" }));
    const field = within(row).getByLabelText("Register name");
    await userEvent.clear(field);
    await userEvent.type(field, "Бар");
    await userEvent.click(within(row).getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("listitem", { name: "Бар" })).toBeTruthy();
    expect(server.find("PATCH /entities/register/reg_1")[0]?.body).toEqual({ name: "Бар" });
  });

  it("issues a new Register code only after confirmation", async () => {
    const server = setupServer({ "PATCH /entities/register/reg_1": () => ({ body: register({ code: "ZZ99ZZ99ZZ" }) }) });
    await openSetup(server);
    const row = screen.getByRole("listitem", { name: "Касса 1" });
    await userEvent.click(within(row).getByRole("button", { name: "New code" }));
    expect(within(dialog()).getByText(/old QR code stops working/)).toBeTruthy();
    await userEvent.click(within(dialog()).getByRole("button", { name: "Cancel" }));
    expect(server.find("PATCH /entities/register/reg_1")).toHaveLength(0);

    await userEvent.click(within(row).getByRole("button", { name: "New code" }));
    await userEvent.click(within(dialog()).getByRole("button", { name: "New code" }));
    expect(await screen.findByText("Register code: ZZ99ZZ99ZZ")).toBeTruthy();
    expect(server.find("PATCH /entities/register/reg_1")[0]?.body).toEqual({ regenerateCode: true });
  });

  it("deletes a Register after confirmation", async () => {
    const server = setupServer({ "DELETE /entities/register/reg_1": () => ({ status: 204 }) });
    await openSetup(server);
    await userEvent.click(within(screen.getByRole("listitem", { name: "Касса 1" })).getByRole("button", { name: "Delete" }));
    await userEvent.click(within(dialog()).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("listitem", { name: "Касса 1" })).toBeNull());
    expect(screen.getByText("This location has no registers yet.")).toBeTruthy();
  });

  it("deletes a Location with its Registers after confirmation", async () => {
    const server = setupServer({ "DELETE /entities/location/loc_1": () => ({ status: 204 }) });
    await openSetup(server);
    await userEvent.click(within(screen.getByRole("region", { name: "Ленина, 1" })).getByRole("button", { name: "Delete location" }));
    expect(within(dialog()).getByText(/archived, not deleted/)).toBeTruthy();
    await userEvent.click(within(dialog()).getByRole("button", { name: "Delete location" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Ленина, 1" })).toBeNull());
    expect(server.find("DELETE /entities/location/loc_1")).toHaveLength(1);
  });
});
