import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cashierSession, docsProgram, errorBody, fakeServer, feedScan, location, ownerSession, register, renderApp, type Handler } from "../../test-utils.tsx";

function panelServer(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/register/reg_1": () => ({ body: register() }),
    "GET /entities/location/loc_1": () => ({ body: location() }),
    "GET /entities/program": () => ({ body: { items: [docsProgram()] } }),
    "GET /registers/reg_1/scans": () => ({ body: { items: [feedScan()] } }),
    ...extra,
  });
}

async function openForm(server: ReturnType<typeof panelServer>) {
  renderApp({ route: "/registers/reg_1?customer=cus_1", session: ownerSession(), server });
  const panel = await screen.findByRole("region", { name: "Customer 🦊 47" });
  await userEvent.click(within(panel).getByRole("button", { name: "Correct balance" }));
  return screen.getByRole("form", { name: "Correct balance" });
}

describe("Customer panel: manual adjustment", () => {
  it("is hidden for a Cashier", async () => {
    renderApp({ route: "/registers/reg_1?customer=cus_1", session: cashierSession(), server: panelServer() });
    await screen.findByRole("region", { name: "Customer 🦊 47" });
    expect(screen.queryByRole("button", { name: "Correct balance" })).toBeNull();
  });

  it("asks for a non-zero change and a reason", async () => {
    const server = panelServer();
    const form = await openForm(server);
    await userEvent.type(within(form).getByLabelText("Change"), "0");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(within(form).getByText("Enter a number other than zero.")).toBeTruthy();
    expect(within(form).getByText("Enter a reason.")).toBeTruthy();
    expect(server.find("POST /commands/operation.adjust")).toHaveLength(0);
  });

  it("subtracts with a reason and shows the new balance", async () => {
    const server = panelServer({ "POST /commands/operation.adjust": () => ({ body: { operation: {}, balance: 2 } }) });
    const form = await openForm(server);
    await userEvent.type(within(form).getByLabelText("Change"), "-1");
    await userEvent.type(within(form).getByLabelText("Reason"), " Accrued by mistake ");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Balance corrected.")).toBeTruthy();
    expect(server.find("POST /commands/operation.adjust")[0]?.body).toEqual({
      customerId: "cus_1",
      programId: "prg_1",
      counter: "stamps",
      amount: -1,
      reason: "Accrued by mistake",
    });
    await waitFor(() => expect(Array.from(document.querySelectorAll("progress")).every((p) => (p as HTMLProgressElement).value === 2)).toBe(true));
  });

  it("explains that the balance cannot go below zero", async () => {
    const form = await openForm(panelServer({ "POST /commands/operation.adjust": () => ({ status: 422, body: errorBody("INSUFFICIENT_BALANCE") }) }));
    await userEvent.type(within(form).getByLabelText("Change"), "-9");
    await userEvent.type(within(form).getByLabelText("Reason"), "Typo");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("The balance cannot go below zero.")).toBeTruthy();
  });

  it("lets the Owner pick the Program when there are several", async () => {
    const server = panelServer({
      "GET /entities/program": () => ({ body: { items: [docsProgram(), docsProgram({ id: "prg_2", attrs: { public: { title: "Чай" } } })] } }),
      "POST /commands/operation.adjust": () => ({ body: { operation: {}, balance: 1 } }),
    });
    const form = await openForm(server);
    await userEvent.selectOptions(within(form).getByLabelText("Program"), "Чай");
    await userEvent.type(within(form).getByLabelText("Change"), "1");
    await userEvent.type(within(form).getByLabelText("Reason"), "Gift");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    await screen.findByText("Balance corrected.");
    expect(server.find("POST /commands/operation.adjust")[0]?.body).toMatchObject({ programId: "prg_2" });
  });
});
