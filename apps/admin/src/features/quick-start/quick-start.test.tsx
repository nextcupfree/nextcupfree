import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cashierSession, customer, docsProgram, errorBody, fakeServer, feedScan, filterOf, location, operation, ownerSession, pointsProgram, register, renderApp, type Handler } from "../../test-utils.tsx";

const list = (...items: unknown[]): Handler => () => ({ body: { items } });
const created: Record<string, Handler> = {
  "POST /entities/location": () => ({ body: location({ name: "Кофейня A" }) }),
  "POST /entities/program": () => ({ body: docsProgram() }),
  "POST /entities/register": () => ({ body: register() }),
};
const ready: Record<string, Handler> = {
  "GET /entities/location": list(location()),
  "GET /entities/register": list(register()),
  "GET /entities/program": list(docsProgram()),
  "GET /registers/reg_1/scans": list(),
};

async function open(handlers: Record<string, Handler>, locale: "en" | "ru" = "en") {
  const server = fakeServer(handlers);
  const view = renderApp({ route: "/quick-start", session: ownerSession(), server, locale });
  await screen.findByRole("heading", { level: 1, name: locale === "en" ? "Quick start" : "Быстрый старт" });
  return { ...view, server };
}
const pick = (name: RegExp) => userEvent.click(screen.getByRole("button", { name }));
const create = () => userEvent.click(screen.getByRole("button", { name: "Create" }));
const posts = (server: ReturnType<typeof fakeServer>) => server.calls.filter((c) => c.method === "POST").map((c) => c.path);

describe("Quick start", () => {
  it("creates a Location, a Program from the template and a Register, then shows the code", async () => {
    const { server } = await open({ ...created, "GET /registers/reg_1/scans": list() });
    await pick(/^Bakery/);
    expect((screen.getByLabelText("Reward") as HTMLInputElement).value).toBe("Free croissant");
    expect((screen.getByLabelText("Location name") as HTMLInputElement).value).toBe("Кофейня A");
    await create();
    expect(await screen.findByRole("img", { name: "QR code of the register “Касса 1”" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open the card on this device" }).getAttribute("href")).toMatch(/\/q\/AB12CD34EF$/);
    expect(posts(server)).toEqual(["/entities/location", "/entities/program", "/entities/register"]);
    expect(server.find("POST /entities/program")[0]?.body).toEqual({
      mechanic: "stamps",
      assetPack: "bakery-croissant",
      counters: { stamps: { welcome: 1, carryOver: false, cooldownMinutes: 0, maxPerOperation: 3, maxPerDay: 5 } },
      rewards: [{ id: "reward-1", counter: "stamps", cost: 8, attrs: { public: { title: "Free croissant" } } }],
      active: true,
    });
    expect(server.find("POST /entities/register")[0]?.body).toEqual({ locationId: "loc_1", name: "Register 1" });
  });

  it("offers the texts in the Owner's language", async () => {
    await open({}, "ru");
    await userEvent.click(screen.getByRole("button", { name: /^Кофейня/ }));
    expect((screen.getByLabelText("Награда") as HTMLInputElement).value).toBe("Бесплатный кофе");
  });

  it("sends nothing until the Reward is filled in", async () => {
    const { server } = await open(created);
    await pick(/^Other/);
    await create();
    expect(screen.getByText("Fill in this field.")).toBeTruthy();
    expect(posts(server)).toEqual([]);
  });

  it("creates only the rest after a failure, with the same idempotency key", async () => {
    let attempts = 0;
    const { server } = await open({
      ...created,
      "GET /registers/reg_1/scans": list(),
      "POST /entities/program": () => (++attempts === 1 ? { status: 500, body: errorBody("INTERNAL") } : { body: docsProgram() }),
    });
    await pick(/^Coffee shop/);
    await create();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByLabelText("Location name")).toBeNull();
    await create();
    await screen.findByRole("img", { name: /QR code/ });
    expect(posts(server)).toEqual(["/entities/location", "/entities/program", "/entities/program", "/entities/register"]);
    const keys = server.find("POST /entities/program").map((c) => c.headers.get("Idempotency-Key"));
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
  });

  it("asks only for the Register when the rest exists", async () => {
    await open({ "GET /entities/location": list(location()), "GET /entities/program": list(docsProgram()) });
    expect(screen.getByLabelText("Register name")).toBeTruthy();
    expect(screen.queryByLabelText("Reward")).toBeNull();
    expect(screen.queryByLabelText("Location name")).toBeNull();
  });

  it("explains a used up Program quota instead of failing", async () => {
    await open({ ...ready, "GET /entities/program": list(docsProgram({ locationIds: ["loc_2"] })) });
    expect(screen.getByText(/Active programs on your plan: 1/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open programs" })).toBeTruthy();
  });

  it("makes the first Accrual for the scanned guest and finishes", async () => {
    const { server } = await open({
      ...ready,
      "GET /registers/reg_1/scans": list(feedScan({ customer: customer({ balances: { prg_1: { stamps: 1 } } }) })),
      "POST /commands/accrual.create": () => ({ body: { operation: operation(), balance: 2 } }),
    });
    expect(await screen.findByText("🦊 47")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Add 1" }));
    expect(await screen.findByText("Done: the first accrual is made")).toBeTruthy();
    expect(server.calls.find((c) => c.path.includes("accrual"))?.body).toMatchObject({ customerId: "cus_1", programId: "prg_1", registerId: "reg_1", amount: 1 });
    expect(screen.getByRole("link", { name: "Print the code" }).getAttribute("href")).toBe("/registers/reg_1/print");
  });

  it("asks for the bill when the Program counts points by receipt", async () => {
    await open({ ...ready, "GET /entities/program": list(pointsProgram()), "GET /registers/reg_1/scans": list(feedScan()) });
    await screen.findByText("🦊 47");
    expect(screen.queryByRole("button", { name: "Add 1" })).toBeNull();
    expect(screen.getByRole("textbox")).toBeTruthy();
  });

  it("shows the finish when there already was an Accrual", async () => {
    const { server } = await open({ ...ready, "GET /entities/operation": list(operation()) });
    expect(screen.getByText("Done: the first accrual is made")).toBeTruthy();
    expect(filterOf(server.find("GET /entities/operation")[0]!)).toEqual([{ field: "kind", op: "eq", value: "accrual" }]);
  });

  it("is closed to a Cashier", async () => {
    const { router } = renderApp({ route: "/quick-start", session: cashierSession() });
    await waitFor(() => expect(router.state.location.pathname).toBe("/registers"));
  });
});

describe("links to the Quick start on /setup", () => {
  const openSetup = async (handlers: Record<string, Handler>) => {
    renderApp({ route: "/setup", session: ownerSession(), server: fakeServer(handlers) });
    await screen.findByRole("form", { name: "Add location" });
    return within(screen.getByRole("main")).queryByRole("link", { name: "Open the quick start" });
  };

  it("is there before the first Accrual only", async () => {
    expect(await openSetup({})).toBeTruthy();
  });

  it("is gone after it", async () => {
    expect(await openSetup({ "GET /entities/operation": list(operation()) })).toBeNull();
  });

  it("is gone when the check fails; the page still works", async () => {
    expect(await openSetup({ "GET /entities/operation": () => ({ status: 500, body: errorBody("INTERNAL") }) })).toBeNull();
  });
});
