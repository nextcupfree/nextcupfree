import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cashierSession, fakeServer, location, ownerSession, register, renderApp } from "../../test-utils.tsx";

const server = () =>
  fakeServer({
    "GET /entities/register/reg_1": () => ({ body: register() }),
    "GET /entities/location/loc_1": () => ({ body: location() }),
  });

afterEach(() => vi.unstubAllGlobals());

describe("PrintPage", () => {
  it("shows the Register QR code with the Business, Location and Register names", async () => {
    renderApp({ route: "/registers/reg_1/print", session: ownerSession(), server: server() });
    expect(await screen.findByRole("img", { name: "QR code of the register “Касса 1”" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Кофейня A" })).toBeTruthy();
    expect(screen.getByText("Ленина, 1 · Касса 1")).toBeTruthy();
    expect(screen.getByText("guest.test/q/AB12CD34EF")).toBeTruthy();
    expect(screen.getByText(/Nothing to install/)).toBeTruthy();
  });

  it("prints", async () => {
    // happy-dom has no window.print.
    const print = vi.fn();
    vi.stubGlobal("print", print);
    renderApp({ route: "/registers/reg_1/print", session: ownerSession(), server: server() });
    await userEvent.click(await screen.findByRole("button", { name: "Print" }));
    expect(print).toHaveBeenCalledTimes(1);
  });

  it("is for the Owner only", async () => {
    const { router } = renderApp({ route: "/registers/reg_1/print", session: cashierSession(), server: server() });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
  });
});
