import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cashier, fakeServer, location, owner, ownerSession, renderApp, type Handler } from "../../test-utils.tsx";

const locations = [location(), location({ id: "loc_2", name: "Мира, 5" })];
const inviteUrl = "http://localhost:5174/invite/tok_secret";

function staffServer(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/staff": () => ({ body: { items: [owner(), cashier(), owner({ id: "stf_owner2", displayName: "Вера", email: "v@example.com" })] } }),
    "GET /entities/location": () => ({ body: { items: locations } }),
    "POST /commands/staff.invite": () => ({ body: { inviteUrl, expiresAt: "2026-12-15T10:00:00Z" } }),
    ...extra,
  });
}

async function openStaff(server: ReturnType<typeof staffServer>) {
  renderApp({ route: "/staff", session: ownerSession(), server });
  return screen.findByRole("form", { name: "Invite" });
}

afterEach(() => {
  delete (navigator as { clipboard?: unknown }).clipboard;
});

describe("StaffPage", () => {
  it("lists Staff members; only other Cashiers can be removed", async () => {
    await openStaff(staffServer());
    const me = screen.getByRole("region", { name: "Анна" });
    expect(within(me).getByText("Анна (you)")).toBeTruthy();
    expect(within(me).queryByRole("button", { name: "Remove" })).toBeNull();
    expect(within(screen.getByRole("region", { name: "Вера" })).queryByRole("button", { name: "Remove" })).toBeNull();
    const boris = screen.getByRole("region", { name: "Борис" });
    expect(within(boris).getByText("Ленина, 1")).toBeTruthy();
    expect(within(boris).getByRole("button", { name: "Remove" })).toBeTruthy();
  });

  it("invites a Cashier for all Locations and shows the one-time link", async () => {
    const server = staffServer();
    const form = await openStaff(server);
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    await userEvent.click(within(form).getByRole("button", { name: "Create invite" }));
    const ready = await screen.findByRole("region", { name: "The invite is ready" });
    expect(server.find("POST /commands/staff.invite")[0]?.body).toEqual({ role: "cashier" });
    expect((within(ready).getByLabelText("Invite link") as HTMLInputElement).value).toBe(inviteUrl);
    expect(within(ready).getByRole("img", { name: "Invite QR code" })).toBeTruthy();
    expect(within(ready).getByText(/^Valid until/)).toBeTruthy();
    await userEvent.click(within(ready).getByRole("button", { name: "Copy" }));
    expect(writeText).toHaveBeenCalledWith(inviteUrl);
    expect(await within(ready).findByText("Copied.")).toBeTruthy();
  });

  it("invites a Cashier for chosen Locations", async () => {
    const server = staffServer();
    const form = await openStaff(server);
    await userEvent.click(within(form).getByRole("radio", { name: "Chosen locations" }));
    await userEvent.click(within(form).getByRole("checkbox", { name: "Мира, 5" }));
    await userEvent.click(within(form).getByRole("button", { name: "Create invite" }));
    await screen.findByRole("region", { name: "The invite is ready" });
    expect(server.find("POST /commands/staff.invite")[0]?.body).toEqual({ role: "cashier", locationIds: ["loc_2"] });
  });

  it("invites an Owner without Locations", async () => {
    const server = staffServer();
    const form = await openStaff(server);
    await userEvent.click(within(form).getByRole("radio", { name: "Owner" }));
    expect(within(form).queryByRole("radio", { name: "Chosen locations" })).toBeNull();
    await userEvent.click(within(form).getByRole("button", { name: "Create invite" }));
    await screen.findByRole("region", { name: "The invite is ready" });
    expect(server.find("POST /commands/staff.invite")[0]?.body).toEqual({ role: "owner" });
  });

  it("asks to copy by hand when the clipboard fails", async () => {
    const form = await openStaff(staffServer());
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async () => Promise.reject(new Error("denied")) }, configurable: true });
    await userEvent.click(within(form).getByRole("button", { name: "Create invite" }));
    await userEvent.click(await screen.findByRole("button", { name: "Copy" }));
    expect(await screen.findByText(/select the link and copy it by hand/)).toBeTruthy();
  });

  it("changes a Cashier's name and Locations", async () => {
    const server = staffServer({ "PATCH /entities/staff/stf_cashier": () => ({ body: cashier({ displayName: "Борис К.", locationIds: ["loc_1", "loc_2"] }) }) });
    await openStaff(server);
    const card = screen.getByRole("region", { name: "Борис" });
    await userEvent.click(within(card).getByRole("button", { name: "Edit" }));
    const name = within(card).getByLabelText("Name");
    await userEvent.clear(name);
    await userEvent.type(name, "Борис К.");
    await userEvent.click(within(card).getByRole("checkbox", { name: "Мира, 5" }));
    await userEvent.click(within(card).getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("region", { name: "Борис К." })).toBeTruthy();
    expect(server.find("PATCH /entities/staff/stf_cashier")[0]?.body).toEqual({ displayName: "Борис К.", locationIds: ["loc_1", "loc_2"] });
  });

  it("returns a Cashier to all Locations with null", async () => {
    const server = staffServer({ "PATCH /entities/staff/stf_cashier": () => { const { locationIds: _all, ...everywhere } = cashier(); return { body: everywhere }; } });
    await openStaff(server);
    const card = screen.getByRole("region", { name: "Борис" });
    await userEvent.click(within(card).getByRole("button", { name: "Edit" }));
    await userEvent.click(within(card).getByRole("radio", { name: "All locations" }));
    await userEvent.click(within(card).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(server.find("PATCH /entities/staff/stf_cashier")).toHaveLength(1));
    expect(server.find("PATCH /entities/staff/stf_cashier")[0]?.body).toEqual({ displayName: "Борис", locationIds: null });
    expect(await within(screen.getByRole("region", { name: "Борис" })).findByText(/All locations/)).toBeTruthy();
  });

  it("removes a Cashier after confirmation", async () => {
    const server = staffServer({ "DELETE /entities/staff/stf_cashier": () => ({ status: 204 }) });
    await openStaff(server);
    await userEvent.click(within(screen.getByRole("region", { name: "Борис" })).getByRole("button", { name: "Remove" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Борис" })).toBeNull());
    expect(server.find("DELETE /entities/staff/stf_cashier")).toHaveLength(1);
  });
});
