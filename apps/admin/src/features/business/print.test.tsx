import { act, screen } from "@testing-library/react";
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

  it("opens with the plain sheet and switches to another item with its instructions", async () => {
    const { container } = renderApp({ route: "/registers/reg_1/print", session: ownerSession(), server: server() });
    const item = (await screen.findByRole("combobox", { name: "What to print" })) as HTMLSelectElement;
    expect(item.value).toBe("sheet");
    expect(screen.getByText(/choose A4 paper/)).toBeTruthy();
    expect(screen.queryByText(/“Takeaway” register/)).toBeNull();

    await userEvent.selectOptions(item, "Takeaway insert (4 per page)");
    expect(container.querySelectorAll("svg.ncf-qr-code")).toHaveLength(4);
    expect(screen.getByText(/“Takeaway” register/)).toBeTruthy();
    expect(screen.getByRole("link", { name: /bag codes/ }).getAttribute("href")).toBe("/bag-codes");

    await userEvent.selectOptions(item, "Cashier phrase (4 per page)");
    expect(screen.getByRole("heading", { name: "What to say to the guest" })).toBeTruthy();
    expect(screen.queryByText(/“Takeaway” register/)).toBeNull();
  });

  it("prints in another language and leaves the admin and the Owner's saved language alone", async () => {
    const { container, server: srv } = renderApp({ route: "/registers/reg_1/print", session: ownerSession(), server: server() });
    const language = (await screen.findByRole("combobox", { name: "Print language" })) as HTMLSelectElement;
    expect(language.value).toBe("en");
    await userEvent.selectOptions(language, "Deutsch");

    expect(screen.getByText(/Keine Installation nötig/)).toBeTruthy();
    expect(container.querySelector("[lang=de] .ncf-print__sheet")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Print" })).toBeTruthy();
    expect((screen.getByRole("combobox", { name: "Language" }) as HTMLSelectElement).value).toBe("en");
    expect(srv.calls.filter((call) => call.method === "PATCH")).toEqual([]);
  });

  it("never shows the previous Register's QR code while the next one loads", async () => {
    let release: () => void = () => undefined;
    const pending = new Promise<void>((r) => {
      release = r;
    });
    const srv = fakeServer({
      "GET /entities/register/reg_1": () => ({ body: register() }),
      "GET /entities/register/reg_2": async () => {
        await pending;
        return { body: register({ id: "reg_2", name: "Касса 2", code: "ZZ99YY88XX" }) };
      },
      "GET /entities/location/loc_1": () => ({ body: location() }),
    });
    const { router } = renderApp({ route: "/registers/reg_1/print", session: ownerSession(), server: srv });
    expect(await screen.findByRole("img", { name: "QR code of the register “Касса 1”" })).toBeTruthy();
    await act(() => router.navigate("/registers/reg_2/print"));
    expect(screen.queryByRole("img", { name: "QR code of the register “Касса 1”" })).toBeNull();
    release();
    expect(await screen.findByRole("img", { name: "QR code of the register “Касса 2”" })).toBeTruthy();
  });

  it("is for the Owner only", async () => {
    const { router } = renderApp({ route: "/registers/reg_1/print", session: cashierSession(), server: server() });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
  });
});
