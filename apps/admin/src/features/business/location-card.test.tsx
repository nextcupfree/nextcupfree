import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { errorBody, fakeServer, location, ownerSession, register, renderApp, type Handler } from "../../test-utils.tsx";

function setupServer(patch: Handler, current = location()) {
  return fakeServer({
    "GET /entities/location": () => ({ body: { items: [current] } }),
    "GET /entities/register": () => ({ body: { items: [register()] } }),
    "PATCH /entities/location/loc_1": patch,
  });
}

async function editLocation(server: ReturnType<typeof setupServer>) {
  renderApp({ route: "/setup", session: ownerSession(), server });
  await screen.findByRole("form", { name: "Add location" });
  const card = screen.getByRole("region", { name: "Ленина, 1" });
  await userEvent.click(within(card).getByRole("button", { name: "Edit" }));
  return card;
}

describe("Location coordinates", () => {
  it("saves coordinates pasted from a map and shows them", async () => {
    const server = setupServer(() => ({ body: location({ coordinates: { lat: 55.755864, lng: 37.617698 } }) }));
    const card = await editLocation(server);
    expect(within(card).getByText(/iPhone will show the guest's card near the location/)).toBeTruthy();
    await userEvent.type(within(card).getByLabelText("Coordinates"), "55.755864, 37.617698");
    await userEvent.click(within(card).getByRole("button", { name: "Save" }));
    expect(await within(card).findByText("55.755864, 37.617698")).toBeTruthy();
    expect(server.find("PATCH /entities/location/loc_1")[0]?.body).toMatchObject({ coordinates: { lat: 55.755864, lng: 37.617698 } });
  });

  it("clears coordinates with an empty field", async () => {
    const server = setupServer(() => ({ body: location() }), location({ coordinates: { lat: 1, lng: 2 } }));
    const card = await editLocation(server);
    const field = within(card).getByLabelText("Coordinates");
    expect((field as HTMLInputElement).value).toBe("1, 2");
    await userEvent.clear(field);
    await userEvent.click(within(card).getByRole("button", { name: "Save" }));
    await within(card).findByRole("button", { name: "Edit" });
    expect(server.find("PATCH /entities/location/loc_1")[0]?.body).toMatchObject({ coordinates: null });
  });

  it("refuses text that is not coordinates without calling the server", async () => {
    const server = setupServer(() => ({ body: location() }));
    const card = await editLocation(server);
    await userEvent.type(within(card).getByLabelText("Coordinates"), "Москва");
    await userEvent.click(within(card).getByRole("button", { name: "Save" }));
    expect(within(card).getByText(/Enter latitude and longitude separated by a comma/)).toBeTruthy();
    expect(server.find("PATCH /entities/location/loc_1")).toHaveLength(0);
  });

  it("shows the server's coordinates error", async () => {
    const server = setupServer(() => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "coordinates", reason: "range" }) }));
    const card = await editLocation(server);
    await userEvent.type(within(card).getByLabelText("Coordinates"), "55, 37");
    await userEvent.click(within(card).getByRole("button", { name: "Save" }));
    expect(await within(card).findByText("Check this field.")).toBeTruthy();
    expect(within(card).getByLabelText("Coordinates").getAttribute("aria-invalid")).toBe("true");
  });
});
