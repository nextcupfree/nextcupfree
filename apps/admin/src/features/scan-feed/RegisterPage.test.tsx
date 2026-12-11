import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rememberedRegister } from "../../shared/current-register.ts";
import {
  cashierSession,
  customer,
  customerEntity,
  docsProgram,
  errorBody,
  fakeServer,
  feedScan,
  location,
  ownerSession,
  register,
  renderApp,
  sseResponse,
  type Handler,
} from "../../test-utils.tsx";

function registerServer(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/register/reg_1": () => ({ body: register() }),
    "GET /entities/location/loc_1": () => ({ body: location() }),
    "GET /entities/program": () => ({ body: { items: [docsProgram()] } }),
    "GET /registers/reg_1/scans": () => ({ body: { items: [] } }),
    ...extra,
  });
}

describe("happy hours chip", () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  const happy = docsProgram({ happyHours: { windows: [{ days: [3], from: "15:00", to: "17:00", bonusPercent: 100 }] } });
  const server = (timezone?: string) =>
    registerServer({
      "GET /entities/location/loc_1": () => ({ body: location(timezone ? { timezone } : {}) }),
      "GET /entities/program": () => ({ body: { items: [happy] } }),
    });

  it("shows the current window by the time zone of the register's Location and updates each minute", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    // Wednesday 2027-03-17 16:59 in Moscow.
    vi.setSystemTime(new Date("2027-03-17T13:59:00Z"));
    renderApp({ route: "/registers/reg_1", session: cashierSession(), server: server("Europe/Moscow") });
    expect(await screen.findByText("Happy hours now +100%")).toBeTruthy();
    // The chip can show before React has run the effect that starts the minute tick: one early jump of
    // the clock would miss it (flaky in CI). So yield to React, then move on one tick, until it is gone.
    for (let tick = 0; tick < 10 && screen.queryByText("Happy hours now +100%"); tick++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
    }
    expect(screen.queryByText("Happy hours now +100%")).toBeNull();
  });

  it("no chip outside the window of the Location's zone", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 16:30 in Moscow is 22:30 in Novosibirsk.
    vi.setSystemTime(new Date("2027-03-17T13:30:00Z"));
    renderApp({ route: "/registers/reg_1", session: cashierSession(), server: server("Asia/Novosibirsk") });
    await screen.findByRole("heading", { name: "Касса 1" });
    expect(screen.queryByText(/Happy hours now/)).toBeNull();
  });
});

describe("RegisterPage", () => {
  it("shows the Register, its Location and remembers it", async () => {
    renderApp({ route: "/registers/reg_1", session: cashierSession(), server: registerServer() });
    expect(await screen.findByRole("heading", { name: "Касса 1" })).toBeTruthy();
    expect(screen.getByText("Ленина, 1")).toBeTruthy();
    expect(screen.getByText(/Ask the guest to scan/)).toBeTruthy();
    // Remembered by an effect that runs after the render the heading came from.
    await waitFor(() => expect(rememberedRegister()).toBe("reg_1"));
  });

  it("never shows the previous Register while the next one loads", async () => {
    let release: () => void = () => undefined;
    const pending = new Promise<void>((r) => {
      release = r;
    });
    const server = registerServer({
      "GET /entities/register/reg_2": async () => {
        await pending;
        return { body: register({ id: "reg_2", name: "Касса 2" }) };
      },
      "GET /registers/reg_2/scans": () => ({ body: { items: [] } }),
    });
    const { router } = renderApp({ route: "/registers/reg_1", session: cashierSession(), server });
    expect(await screen.findByRole("heading", { name: "Касса 1" })).toBeTruthy();
    await act(() => router.navigate("/registers/reg_2"));
    expect(screen.queryByRole("heading", { name: "Касса 1" })).toBeNull();
    release();
    expect(await screen.findByRole("heading", { name: "Касса 2" })).toBeTruthy();
  });

  it("lists scans with marker, push state and balance", async () => {
    const server = registerServer({
      "GET /registers/reg_1/scans": () => ({
        body: { items: [feedScan({ customer: customer({ pushReady: true }) }), feedScan({ id: "scn_2", customer: customer({ id: "cus_2", marker: "🐻 12" }) })] },
      }),
    });
    renderApp({ route: "/registers/reg_1", session: cashierSession(), server });
    const fox = await screen.findByRole("button", { name: "Open the card of 🦊 47" });
    expect(within(fox).getByText("🔔 notifications on")).toBeTruthy();
    expect(within(fox).getByText(/3/)).toBeTruthy();
    const bear = screen.getByRole("button", { name: "Open the card of 🐻 12" });
    expect(within(bear).queryByText("🔔 notifications on")).toBeNull();
  });

  it("opens the Customer panel for a selected scan", async () => {
    const server = registerServer({ "GET /registers/reg_1/scans": () => ({ body: { items: [feedScan()] } }) });
    const { router } = renderApp({ route: "/registers/reg_1", session: cashierSession(), server });
    await userEvent.click(await screen.findByRole("button", { name: "Open the card of 🦊 47" }));
    expect(screen.getByRole("region", { name: "Customer 🦊 47" })).toBeTruthy();
    expect(router.state.location.search).toBe("?customer=cus_1");
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("region", { name: "Customer 🦊 47" })).toBeNull();
  });

  it("loads a Customer opened by link", async () => {
    const server = registerServer({ "GET /entities/customer/cus_5": () => ({ body: customerEntity({ id: "cus_5", marker: "🐙 05" }) }) });
    renderApp({ route: "/registers/reg_1?customer=cus_5", session: cashierSession(), server });
    expect(await screen.findByRole("region", { name: "Customer 🐙 05" })).toBeTruthy();
  });

  it("shows only active Programs of this Location", async () => {
    const server = registerServer({
      "GET /entities/program": () => ({
        body: {
          items: [
            docsProgram({ id: "prg_other", locationIds: ["loc_2"] }),
            docsProgram({ id: "prg_off", active: false }),
            docsProgram({ id: "prg_here", locationIds: ["loc_1"] }),
          ],
        },
      }),
      "GET /registers/reg_1/scans": () => ({ body: { items: [feedScan({ customer: customer({ balances: { prg_here: { stamps: 2 }, prg_other: { stamps: 5 } } }) })] } }),
    });
    renderApp({ route: "/registers/reg_1", session: cashierSession(), server });
    const card = await screen.findByRole("button", { name: "Open the card of 🦊 47" });
    expect(card.querySelectorAll("progress")).toHaveLength(1);
    expect((card.querySelector("progress") as HTMLProgressElement).value).toBe(2);
  });

  it("asks the Owner to create a Program when none is active", async () => {
    const server = registerServer({ "GET /entities/program": () => ({ body: { items: [] } }) });
    renderApp({ route: "/registers/reg_1", session: ownerSession(), server });
    expect(await screen.findByRole("link", { name: "Create a program" })).toBeTruthy();
  });

  it("shows that live updates are on while the event stream is open", async () => {
    const server = registerServer({ "GET /registers/reg_1/events": () => sseResponse([]) });
    renderApp({ route: "/registers/reg_1", session: cashierSession(), server });
    await waitFor(() => expect(screen.getByRole("status", { name: "Live updates" }).textContent).toBe("Live"));
  });

  it("warns when live updates stop and reconnects on request", async () => {
    const server = registerServer();
    renderApp({ route: "/registers/reg_1", session: cashierSession(), server });
    await userEvent.click(await screen.findByRole("button", { name: "Reconnect" }));
    expect(screen.getByRole("status", { name: "Live updates" }).textContent).not.toBe("Live");
    await waitFor(() => expect(server.find("GET /registers/reg_1/events")).toHaveLength(2));
  });

  it("forgets a Register that no longer exists", async () => {
    const server = fakeServer({ "GET /entities/register/reg_1": () => ({ status: 404, body: errorBody("NOT_FOUND") }) });
    localStorage.setItem("ncf.admin.registerId", "reg_1");
    renderApp({ route: "/registers/reg_1", session: cashierSession(), server });
    expect(await screen.findByText("Not found.")).toBeTruthy();
    // Forgotten by an effect that runs after the error render.
    await waitFor(() => expect(rememberedRegister()).toBeNull());
  });

  it("goes back to the picker on Change register", async () => {
    const { router } = renderApp({ route: "/registers/reg_1", session: cashierSession(), server: registerServer() });
    await userEvent.click(await screen.findByRole("button", { name: "Change register" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
    expect(rememberedRegister()).toBeNull();
  });
});
