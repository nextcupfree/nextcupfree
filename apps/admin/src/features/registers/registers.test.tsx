import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { rememberedRegister } from "../../shared/current-register.ts";
import { cashierSession, fakeServer, location, ownerSession, register, renderApp } from "../../test-utils.tsx";

describe("RegistersPage", () => {
  it("groups Registers by Location", async () => {
    const server = fakeServer({
      "GET /entities/location": () => ({ body: { items: [location(), location({ id: "loc_2", name: "Мира, 5" })] } }),
      "GET /entities/register": () => ({ body: { items: [register(), register({ id: "reg_2", name: "Касса 2", locationId: "loc_2" }), register({ id: "reg_3", name: "Бар", locationId: "loc_1" })] } }),
    });
    renderApp({ route: "/registers", session: cashierSession(), server });
    const first = await screen.findByRole("heading", { name: "Ленина, 1" });
    expect(first.parentElement?.textContent).toContain("Касса 1");
    expect(first.parentElement?.textContent).toContain("Бар");
    expect(screen.getByRole("heading", { name: "Мира, 5" }).parentElement?.textContent).toContain("Касса 2");
  });

  it("follows every page of the list", async () => {
    const server = fakeServer({
      "GET /entities/location": () => ({ body: { items: [location()] } }),
      "GET /entities/register": (call) =>
        new URLSearchParams(call.search).get("cursor") === "c2"
          ? { body: { items: [register({ id: "reg_2", name: "Касса 2" })] } }
          : { body: { items: [register()], nextCursor: "c2" } },
    });
    renderApp({ route: "/registers", session: cashierSession(), server });
    expect(await screen.findByRole("link", { name: "Касса 2" })).toBeTruthy();
  });

  it("remembers the chosen Register and opens it", async () => {
    const server = fakeServer({
      "GET /entities/location": () => ({ body: { items: [location()] } }),
      "GET /entities/register": () => ({ body: { items: [register()] } }),
      "GET /entities/register/reg_1": () => ({ body: register() }),
      "GET /registers/reg_1/scans": () => ({ body: { items: [] } }),
    });
    const { router } = renderApp({ route: "/registers", session: cashierSession(), server });
    await userEvent.click(await screen.findByRole("link", { name: "Касса 1" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/registers/reg_1"));
    expect(rememberedRegister()).toBe("reg_1");
  });

  it("points an Owner without Registers to setup", async () => {
    renderApp({ route: "/registers", session: ownerSession() });
    expect(await screen.findByRole("link", { name: "Create a location and a register" })).toBeTruthy();
  });

  it("tells a Cashier without Registers to ask the Owner", async () => {
    renderApp({ route: "/registers", session: cashierSession() });
    expect(await screen.findByText("No registers are available to you — ask the owner.")).toBeTruthy();
  });
});
