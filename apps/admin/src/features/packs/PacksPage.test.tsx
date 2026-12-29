import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { Query } from "../../shared/types.ts";
import { cashier, cashierSession, customerEntity, errorBody, fakeServer, filterOf, owner, ownerSession, packType, prepaidPack, renderApp, type Handler } from "../../test-utils.tsx";

const columns = (...names: string[]) => names.map((name) => ({ name, type: "number" }));

function server(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/pack-type": () => ({ body: { items: [packType({ id: "pkt_off", title: "Старый", active: false }), packType()] } }),
    "GET /entities/prepaid-pack": () => ({ body: { items: [prepaidPack(), prepaidPack({ id: "ppk_2", status: "refunded", left: 0, refundAmount: 50000 })] } }),
    "GET /entities/prepaid-pack/ppk_1": () => ({ body: prepaidPack() }),
    "GET /entities/customer": () => ({ body: { items: [customerEntity()] } }),
    "GET /entities/staff": () => ({ body: { items: [owner(), cashier()] } }),
    "POST /query": (call) =>
      (call.body as Query).dimensions
        ? { body: { columns: columns("staffId", "kind", "count", "sum:units", "sum:amount"), rows: [["stf_cashier", "sale", 2, 20, 320000], ["stf_gone", "use", 1, -3, 0]], truncated: false } }
        : { body: { columns: columns("sum:units"), rows: [[17]], truncated: false } },
    ...extra,
  });
}

async function open(s = server(), route = "/packs") {
  renderApp({ route, session: ownerSession(), server: s });
  await screen.findByRole("heading", { name: "Prepaid packs" });
  return s;
}
const rowsOf = async (name: string) => within(await screen.findByRole("table", { name })).getAllByRole("row").slice(1);

describe("Prepaid packs page", () => {
  it("is for the Owner only", async () => {
    const s = server();
    const { router } = renderApp({ route: "/packs", session: cashierSession(), server: s });
    await waitFor(() => expect(router.state.location.pathname).not.toBe("/packs"));
    expect(s.find("GET /entities/prepaid-pack")).toHaveLength(0);
  });

  it("creates a Pack type after checking the fields", async () => {
    const s = await open(server({ "POST /entities/pack-type": () => ({ status: 201, body: packType() }) }));
    await userEvent.click(await screen.findByRole("button", { name: "Add a pack" }));
    const form = screen.getByRole("form", { name: "New pack" });
    await userEvent.type(within(form).getByLabelText(/^Number of servings/), "1");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    for (const text of ["Enter a name of up to 60 characters.", "From 2 to 100.", "Enter a price, for example 1600."]) expect(within(form).getByText(text)).toBeTruthy();
    expect(s.find("POST /entities/pack-type")).toHaveLength(0);
    await userEvent.type(within(form).getByLabelText(/^Name/), " 10 кофе ");
    await userEvent.type(within(form).getByLabelText(/^Number of servings/), "0");
    await userEvent.type(within(form).getByLabelText(/^Price of the whole pack/), "1600,50");
    await userEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByRole("form", { name: "New pack" })).toBeNull());
    expect(s.find("POST /entities/pack-type")[0]?.body).toEqual({ title: "10 кофе", units: 10, price: { amount: 160050, currency: "RUB" } });
  });

  it("shows the ones on sale first, edits one and explains the limit of 10", async () => {
    const s = await open(
      server({
        "PATCH /entities/pack-type/pkt_1": () => ({ body: packType() }),
        "PATCH /entities/pack-type/pkt_off": () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field: "active", reason: "tooMany" }) }),
      }),
    );
    const [first, second] = await rowsOf("On offer");
    expect(first?.textContent).toContain("10 кофе101,600 ₽On sale");
    await userEvent.click(within(second as HTMLElement).getByRole("button", { name: "Sell again" }));
    expect(await screen.findByText(/At most 10 packs can be on sale/)).toBeTruthy();
    await userEvent.click(within(first as HTMLElement).getByRole("button", { name: "Edit" }));
    const price = screen.getByLabelText(/^Price of the whole pack/);
    await userEvent.clear(price);
    await userEvent.type(price, "1700");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(s.find("PATCH /entities/pack-type/pkt_1")[0]?.body).toEqual({ title: "10 кофе", units: 10, price: { amount: 170000, currency: "RUB" } }));
  });

  it("shows what is owed and the entries by Cashier for a period", async () => {
    const s = await open();
    expect(await screen.findByText("Servings still to give out: 17")).toBeTruthy();
    const [sold, used] = await rowsOf("Totals");
    expect(sold?.textContent).toBe("Борис23,200 ₽000 ₽");
    expect(used?.textContent).toBe("Deleted00 ₽300 ₽");
    await userEvent.selectOptions(screen.getByLabelText("Period"), "7 days");
    await waitFor(() => {
      const filters = s.find("POST /query").map((c) => JSON.stringify((c.body as Query).filters));
      expect(filters).toContain('[{"field":"createdAt","op":"gte","value":"-7d"}]');
    });
  });

  it("filters the sold packs by the URL and loads the next page", async () => {
    const s = await open(
      server({
        "GET /entities/prepaid-pack": (call) =>
          call.search.includes("cursor=") ? { body: { items: [prepaidPack({ id: "ppk_3", title: "Второй" })] } } : { body: { items: [prepaidPack()], nextCursor: "c1" } },
      }),
      "/packs?status=active",
    );
    const [row] = await rowsOf("Packs sold");
    expect(row?.textContent).toContain("🦊 4710 кофе7 of 101,600 ₽ActiveБорис");
    expect(filterOf(s.find("GET /entities/prepaid-pack")[0]!)).toEqual([{ field: "status", op: "eq", value: "active" }]);
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(await screen.findByText("Второй")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });

  it("records a refund with the suggested or another amount after a confirmation", async () => {
    const s = await open(server({ "POST /commands/pack.refund": () => ({ body: { pack: prepaidPack({ status: "refunded", left: 0, refundAmount: 100000 }), entry: {} } }) }));
    const [active, closed] = await rowsOf("Packs sold");
    expect(closed?.textContent).toContain("Refunded 500 ₽");
    expect(within(closed as HTMLElement).queryByRole("button")).toBeNull();
    await userEvent.click(within(active as HTMLElement).getByRole("button", { name: "Refund" }));
    const amount = (await screen.findByLabelText(/^Refund amount/)) as HTMLInputElement;
    expect(amount.value).toBe("1120");
    await userEvent.clear(amount);
    await userEvent.type(amount, "1601");
    await userEvent.click(screen.getByRole("button", { name: "Record the refund" }));
    expect(screen.getByText("Enter an amount from 0 to 1,600 ₽.")).toBeTruthy();
    await userEvent.clear(amount);
    await userEvent.type(amount, "1000");
    await userEvent.click(screen.getByRole("button", { name: "Record the refund" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).toContain("Record a refund of 1,000 ₽?");
    expect(s.find("POST /commands/pack.refund")).toHaveLength(0);
    const queries = s.find("POST /query").length;
    await userEvent.click(within(dialog).getByRole("button", { name: "Record" }));
    expect(await screen.findByText("Refunded 1,000 ₽")).toBeTruthy();
    expect(s.find("POST /commands/pack.refund")[0]?.body).toEqual({ packId: "ppk_1", amount: 100000 });
    await waitFor(() => expect(s.find("POST /query").length).toBeGreaterThan(queries));
  });

  /** The answers of `GET /entities/prepaid-pack/ppk_1` in turn; the last one repeats. */
  const packNow = (...answers: ReturnType<typeof prepaidPack>[]): Record<string, Handler> => {
    let asked = 0;
    return {
      "GET /entities/prepaid-pack/ppk_1": () => ({ body: answers[Math.min(asked++, answers.length - 1)] }),
      "POST /commands/pack.refund": () => ({ body: { pack: prepaidPack({ status: "refunded", left: 0, refundAmount: 80000 }), entry: {} } }),
    };
  };
  const fewer = prepaidPack({ left: 5, suggestedRefund: 80000 });
  const usedUp = prepaidPack({ left: 0, status: "used" });
  const openRefund = async () => {
    const [row] = await rowsOf("Packs sold");
    await userEvent.click(within(row as HTMLElement).getByRole("button", { name: "Refund" }));
  };
  const confirmRefund = async () => {
    await userEvent.click(screen.getByRole("button", { name: "Record the refund" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Record" }));
  };

  it("suggests the refund for what is left now, not when the list was loaded", async () => {
    await open(server(packNow(fewer)));
    await openRefund();
    expect(((await screen.findByLabelText(/^Refund amount/)) as HTMLInputElement).value).toBe("800");
    expect((await rowsOf("Packs sold"))[0]?.textContent).toContain("5 of 10");
  });

  it("does not record an amount for servings given out while the form was open", async () => {
    const s = await open(server(packNow(prepaidPack(), fewer)));
    await openRefund();
    const amount = (await screen.findByLabelText(/^Refund amount/)) as HTMLInputElement;
    expect(amount.value).toBe("1120");
    await confirmRefund();
    expect(await screen.findByText(/servings left have changed/)).toBeTruthy();
    expect(s.find("POST /commands/pack.refund")).toHaveLength(0);
    expect(amount.value).toBe("800");
    await confirmRefund();
    await waitFor(() => expect(s.find("POST /commands/pack.refund")[0]?.body).toEqual({ packId: "ppk_1", amount: 80000 }));
  });

  it.each([
    ["before the form opens", [usedUp]],
    ["while the form is open", [prepaidPack(), usedUp]],
  ])("says that the pack was closed %s", async (_when, answers) => {
    const s = await open(server(packNow(...answers)));
    await openRefund();
    if (answers.length > 1) {
      await screen.findByLabelText(/^Refund amount/);
      await confirmRefund();
    }
    expect(await screen.findByText("This pack is already closed.")).toBeTruthy();
    expect(screen.queryByLabelText(/^Refund amount/)).toBeNull();
    expect(s.find("POST /commands/pack.refund")).toHaveLength(0);
  });

  it("does not record a refund when what is left cannot be checked", async () => {
    let asked = 0;
    const s = await open(server({ "GET /entities/prepaid-pack/ppk_1": () => (asked++ ? { status: 500, body: errorBody("INTERNAL") } : { body: prepaidPack() }) }));
    await openRefund();
    await screen.findByLabelText(/^Refund amount/);
    await confirmRefund();
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(s.find("POST /commands/pack.refund")).toHaveLength(0);
  });
});
