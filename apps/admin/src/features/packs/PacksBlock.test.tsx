import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { CustomerPack } from "../../shared/types.ts";
import { cashierSession, customer, customerEntity, customerPack, docsProgram, errorBody, fakeServer, feedScan, location, packType, prepaidPack, register, renderApp, type Handler } from "../../test-utils.tsx";

const soon = () => new Date(Date.now() + 5 * 60_000).toISOString();
const undoUse = () => ({ entryId: "pen_2", kind: "use" as const, units: 1, until: soon() });
const undoSale = () => ({ entryId: "pen_1", kind: "sale" as const, units: 10, until: soon() });
const refused = (details: Record<string, unknown>, code = "VALIDATION_FAILED"): Handler => () => ({ status: code === "VALIDATION_FAILED" ? 400 : 422, body: errorBody(code, details) });

/** `packs.now` is what the server says about the Customer at the moment. */
function server(packs: { now: CustomerPack[] }, extra: Record<string, Handler> = {}) {
  const of = () => (packs.now.length > 0 ? { packs: packs.now } : {});
  return fakeServer({
    "GET /entities/register/reg_1": () => ({ body: register() }),
    "GET /entities/location/loc_1": () => ({ body: location() }),
    "GET /entities/program": () => ({ body: { items: [docsProgram()] } }),
    "GET /entities/pack-type": () => ({ body: { items: [packType()] } }),
    "GET /entities/customer/cus_1": () => ({ body: customerEntity(of()) }),
    "GET /registers/reg_1/scans": () => ({ body: { items: [feedScan({ customer: customer(of()) })] } }),
    ...extra,
  });
}

async function openBlock(s: ReturnType<typeof server>) {
  renderApp({ route: "/registers/reg_1?customer=cus_1", session: cashierSession(), server: s });
  return screen.findByRole("region", { name: "Prepaid packs" });
}

describe("Prepaid packs on the Register page", () => {
  it("is not shown when nothing is sold or on sale", async () => {
    const s = server({ now: [] }, { "GET /entities/pack-type": () => ({ body: { items: [] } }) });
    renderApp({ route: "/registers/reg_1?customer=cus_1", session: cashierSession(), server: s });
    await screen.findByRole("region", { name: "Customer 🦊 47" });
    await waitFor(() => expect(s.find("GET /entities/pack-type")).toHaveLength(1));
    expect(screen.queryByRole("region", { name: "Prepaid packs" })).toBeNull();
  });

  it("sells a pack with the terms on the screen after the receipt reminder", async () => {
    const packs = { now: [] as CustomerPack[] };
    const s = server(packs, {
      "GET /entities/pack-type": () => ({ body: { items: [packType(), packType({ id: "pkt_2", title: "5 обедов", units: 5, price: { amount: 200050, currency: "RUB" } })] } }),
      "POST /commands/pack.sell": () => {
        packs.now = [customerPack({ title: "5 обедов", units: 5, left: 5, undo: undoSale() })];
        return { body: { pack: prepaidPack(), entry: {} } };
      },
    });
    const block = await openBlock(s);
    await userEvent.click(within(block).getByRole("button", { name: "Sell a prepaid pack" }));
    await userEvent.selectOptions(within(block).getByLabelText("Pack"), "pkt_2");
    expect(block.textContent).toContain("Take the payment at the till first: 2,000.50 ₽.");
    expect(block.textContent).toContain("100% prepayment");
    await userEvent.click(within(block).getByRole("button", { name: "Paid, record it" }));
    expect(await within(block).findByText("Pack recorded: 5 обедов.")).toBeTruthy();
    expect(within(block).getByRole("group", { name: "5 обедов" }).textContent).toContain("5 of 5 left");
    const call = s.find("POST /commands/pack.sell")[0];
    expect(call?.body).toEqual({ customerId: "cus_1", packTypeId: "pkt_2", units: 5, price: { amount: 200050, currency: "RUB" }, registerId: "reg_1" });
    expect(call?.headers.get("idempotency-key")).toBeTruthy();
  });

  it("writes off and gives back without a push-ready guest", async () => {
    const packs = { now: [customerPack()] };
    const s = server(packs, {
      "POST /commands/pack.use": () => {
        packs.now = [customerPack({ left: 5, undo: { ...undoUse(), units: 2 } })];
        return { body: { pack: prepaidPack({ left: 5 }), entry: {} } };
      },
      "POST /commands/pack.undo": () => {
        packs.now = [customerPack()];
        return { body: { pack: prepaidPack(), entry: {} } };
      },
    });
    const block = await openBlock(s);
    expect(within(block).getAllByRole("button", { name: /^Write off/ })).toHaveLength(5);
    await userEvent.click(within(block).getByRole("button", { name: "Write off 2" }));
    expect(await within(block).findByText(/^Written off: 2, 5 left/)).toBeTruthy();
    expect(s.find("POST /commands/pack.use")[0]?.body).toEqual({ packId: "ppk_1", units: 2, registerId: "reg_1" });
    await userEvent.click(await within(block).findByRole("button", { name: "Give back 2" }));
    expect(await within(block).findByText("Given back to the pack: 2.")).toBeTruthy();
    expect(s.find("POST /commands/pack.undo")[0]?.body).toEqual({ entryId: "pen_2" });
    expect(block.textContent).toContain("7 of 10 left");
  });

  it("offers no more than what is left and hides an undo that is over", async () => {
    const past = new Date(Date.now() - 1000).toISOString();
    const packs = { now: [customerPack({ left: 2, undo: { ...undoUse(), until: past } }), customerPack({ id: "ppk_2", title: "Пустой", left: 0, status: "used", undo: { ...undoUse(), until: past } })] };
    const block = await openBlock(server(packs));
    expect(within(block).getAllByRole("button", { name: /^Write off/ })).toHaveLength(2);
    expect(within(block).queryByRole("button", { name: /^Give back/ })).toBeNull();
    expect(within(block).queryByRole("group", { name: "Пустой" })).toBeNull();
  });

  it("asks before cancelling a sale", async () => {
    const s = server({ now: [customerPack({ left: 10, undo: undoSale() })] }, { "POST /commands/pack.undo": () => ({ body: { pack: prepaidPack({ status: "cancelled" }), entry: {} } }) });
    const block = await openBlock(s);
    await userEvent.click(within(block).getByRole("button", { name: "Cancel the sale" }));
    const dialog = await screen.findByRole("dialog");
    expect(s.find("POST /commands/pack.undo")).toHaveLength(0);
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel the sale" }));
    expect(await within(block).findByText("The sale is cancelled.")).toBeTruthy();
  });

  it.each([
    [refused({ field: "packId", reason: "noScan" }), /^Ask the guest to scan the code of this register/],
    [refused({ field: "packId", reason: "closed" }), /^This pack is already closed/],
    [refused({ balance: 0, cost: 1 }, "INSUFFICIENT_BALANCE"), /^Not enough in the pack: 0 left/],
  ])("explains a refused write-off %#", async (handler, text) => {
    const block = await openBlock(server({ now: [customerPack()] }, { "POST /commands/pack.use": handler }));
    await userEvent.click(within(block).getByRole("button", { name: "Write off 1" }));
    expect(await within(block).findByText(text)).toBeTruthy();
  });

  it("loads the new terms after a refused sale", async () => {
    let price = 160000;
    const s = server(
      { now: [] },
      {
        "GET /entities/pack-type": () => ({ body: { items: [packType({ price: { amount: price, currency: "RUB" } })] } }),
        "POST /commands/pack.sell": (call) => {
          price = 170000;
          return refused({ field: "price", reason: "changed" })(call);
        },
      },
    );
    const block = await openBlock(s);
    await userEvent.click(within(block).getByRole("button", { name: "Sell a prepaid pack" }));
    await userEvent.click(within(block).getByRole("button", { name: "Paid, record it" }));
    expect(await within(block).findByText(/The owner has changed the terms/)).toBeTruthy();
    await waitFor(() => expect(block.textContent).toContain("till first: 1,700 ₽."));
  });

  it("repeats a write-off with an unknown outcome under the same key", async () => {
    const s = server({ now: [customerPack()] }, { "POST /commands/pack.use": () => ({ status: 500, body: errorBody("INTERNAL") }) });
    const block = await openBlock(s);
    for (let i = 1; i <= 2; i++) {
      await userEvent.click(within(block).getByRole("button", { name: "Write off 1" }));
      await waitFor(() => expect(s.find("POST /commands/pack.use")).toHaveLength(i));
      await waitFor(() => expect((within(block).getByRole("button", { name: "Write off 1" }) as HTMLButtonElement).disabled).toBe(false));
    }
    const keys = s.find("POST /commands/pack.use").map((c) => c.headers.get("idempotency-key"));
    expect(keys[1]).toBe(keys[0]);
  });

  it("follows pack.changed from another device", async () => {
    let send: (text: string) => void = () => undefined;
    const body = new ReadableStream<Uint8Array>({ start: (c) => void (send = (text) => c.enqueue(new TextEncoder().encode(text))) });
    const s = server({ now: [customerPack()] }, { "GET /registers/reg_1/events": () => new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } }) });
    const block = await openBlock(s);
    const data = { customer: customer({ packs: [customerPack({ left: 3 })] }), pack: {}, entry: {} };
    act(() => send(`id: e1\nevent: pack.changed\ndata: ${JSON.stringify(data)}\n\n`));
    expect(await within(block).findByText("3 of 10 left")).toBeTruthy();
  });
});
