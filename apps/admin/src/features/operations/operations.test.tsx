import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { cashier, cashierSession, customerEntity, docsProgram, errorBody, fakeServer, filterOf, operation, owner, ownerSession, register, renderApp, type Handler } from "../../test-utils.tsx";

const ops = [
  operation({ id: "op_old", createdAt: "2026-12-07T09:00:00Z", amount: 2 }),
  operation({ id: "op_new", createdAt: "2026-12-08T09:00:00Z", kind: "adjustment", amount: -1, staffId: "stf_owner", registerId: undefined, reason: "Ошибка кассира" } as never),
  operation({ id: "op_welcome", createdAt: "2026-12-07T12:00:00Z", kind: "welcome", customerId: "cus_hidden", staffId: undefined, registerId: undefined } as never),
];

function logServer(extra: Record<string, Handler> = {}) {
  return fakeServer({
    "GET /entities/operation": () => ({ body: { items: ops } }),
    "GET /entities/customer": () => ({ body: { items: [customerEntity()] } }),
    "GET /entities/register": () => ({ body: { items: [register()] } }),
    "GET /entities/staff": () => ({ body: { items: [owner(), cashier()] } }),
    "GET /entities/program": () => ({ body: { items: [docsProgram()] } }),
    ...extra,
  });
}

const rows = () => screen.getAllByRole("row").slice(1);

describe("OperationsPage", () => {
  it("shows the last 7 days newest first with names resolved", async () => {
    const server = logServer();
    renderApp({ route: "/operations", session: ownerSession(), server });
    await waitFor(() => expect(rows()).toHaveLength(3));
    const [first, second, third] = rows();
    expect(within(first!).getByText("Correction")).toBeTruthy();
    expect(within(first!).getByText("-1")).toBeTruthy();
    expect(within(first!).getByText("you")).toBeTruthy();
    expect(within(first!).getByText("Ошибка кассира")).toBeTruthy();
    expect(within(second!).getByText("Welcome")).toBeTruthy();
    expect(within(second!).getAllByText("—")).toHaveLength(3);
    expect(within(third!).getByText("+2")).toBeTruthy();
    expect(within(third!).getByText("🦊 47")).toBeTruthy();
    expect(within(third!).getByText("Касса 1")).toBeTruthy();
    expect(within(third!).getByText("Борис")).toBeTruthy();
    expect(filterOf(server.find("GET /entities/operation")[0]!)).toEqual([{ field: "createdAt", op: "gte", value: "-7d" }]);
    expect(filterOf(server.find("GET /entities/customer")[0]!)).toEqual([{ field: "id", op: "in", value: ["cus_1", "cus_hidden"] }]);
  });

  it("filters by period, kind and Program", async () => {
    const server = logServer();
    renderApp({ route: "/operations", session: ownerSession(), server });
    await waitFor(() => expect(rows()).toHaveLength(3));
    await userEvent.selectOptions(screen.getByLabelText("Period"), "30 days");
    await userEvent.selectOptions(screen.getByLabelText("Kind"), "Redemption");
    await userEvent.selectOptions(screen.getByLabelText("Program"), "Бесплатный кофе");
    await waitFor(() =>
      expect(filterOf(server.find("GET /entities/operation").at(-1)!)).toEqual([
        { field: "createdAt", op: "gte", value: "-30d" },
        { field: "kind", op: "eq", value: "redemption" },
        { field: "programId", op: "eq", value: "prg_1" },
      ]),
    );
  });

  it("offers Card imports in the kind filter", async () => {
    renderApp({ route: "/operations", session: ownerSession(), server: logServer() });
    await waitFor(() => expect(rows()).toHaveLength(3));
    const options = Array.from((screen.getByLabelText("Kind") as HTMLSelectElement).options).map((o) => o.textContent);
    expect(options).toContain("Card import");
  });

  it("shows expiries and the bill of a receipt accrual", async () => {
    const server = logServer({
      "GET /entities/operation": () => ({
        body: {
          items: [
            operation({ id: "op_exp", createdAt: "2026-12-08T10:00:00Z", kind: "expiry", amount: -40, staffId: undefined, registerId: undefined } as never),
            operation({ id: "op_bill", createdAt: "2026-12-08T09:00:00Z", amount: 25, receiptAmount: 50000 } as never),
          ],
        },
      }),
    });
    renderApp({ route: "/operations", session: ownerSession(), server });
    await waitFor(() => expect(rows()).toHaveLength(2));
    const [expiry, bill] = rows();
    expect(within(expiry!).getByText("Expiry")).toBeTruthy();
    expect(within(expiry!).getByText("-40")).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Bill" })).toBeTruthy();
    expect(within(bill!).getByText("500 ₽")).toBeTruthy();
    const options = Array.from((screen.getByLabelText("Kind") as HTMLSelectElement).options).map((o) => o.textContent);
    expect(options).toContain("Expiry");
  });

  it("names tier and referral bonuses and filters by them", async () => {
    const server = logServer({
      "GET /entities/operation": () => ({
        body: {
          items: [
            operation({ id: "op_tier", createdAt: "2026-12-08T10:00:00Z", kind: "tier", amount: 1 }),
            operation({ id: "op_ref", createdAt: "2026-12-08T09:00:00Z", kind: "referral", amount: 2, staffId: undefined, registerId: undefined } as never),
          ],
        },
      }),
    });
    renderApp({ route: "/operations", session: ownerSession(), server });
    await waitFor(() => expect(rows()).toHaveLength(2));
    const [tier, referral] = rows();
    expect(within(tier!).getByText("Tier bonus")).toBeTruthy();
    expect(within(referral!).getByText("Referral bonus")).toBeTruthy();
    const options = Array.from((screen.getByLabelText("Kind") as HTMLSelectElement).options).map((o) => o.textContent);
    expect(options).toEqual(expect.arrayContaining(["Tier bonus", "Referral bonus"]));
    await userEvent.selectOptions(screen.getByLabelText("Kind"), "Tier bonus");
    await waitFor(() => expect(filterOf(server.find("GET /entities/operation").at(-1)!)).toContainEqual({ field: "kind", op: "eq", value: "tier" }));
  });

  it("names the bonuses in Russian", async () => {
    const server = logServer({ "GET /entities/operation": () => ({ body: { items: [operation({ kind: "referral", amount: 2 })] } }) });
    renderApp({ route: "/operations", session: ownerSession(), server, locale: "ru" });
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(within(rows()[0]!).getByText("За друга")).toBeTruthy();
    const options = Array.from((screen.getByLabelText("Тип") as HTMLSelectElement).options).map((o) => o.textContent);
    expect(options).toEqual(expect.arrayContaining(["За друга", "Бонус уровня", "Счастливые часы", "Подарок ко дню рождения"]));
  });

  it("stops at 1000 rows and says so", async () => {
    let page = 0;
    const server = logServer({
      "GET /entities/operation": () => {
        page += 1;
        const items = Array.from({ length: 200 }, (_, i) => operation({ id: `op_${page}_${i}` }));
        return { body: { items, nextCursor: `c${page}` } };
      },
      "GET /entities/customer": () => ({ body: { items: [] } }),
    });
    renderApp({ route: "/operations", session: ownerSession(), server });
    expect(await screen.findByText(/Only the first 1,?000 operations/, undefined, { timeout: 5000 })).toBeTruthy();
    expect(server.find("GET /entities/operation")).toHaveLength(5);
    expect(rows()).toHaveLength(1000);
  });

  it("works for a Cashier without the Staff list", async () => {
    const server = logServer({ "GET /entities/register": () => ({ status: 403, body: errorBody("FORBIDDEN") }) });
    renderApp({ route: "/operations", session: cashierSession(), server });
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(server.find("GET /entities/staff")).toHaveLength(0);
    const third = rows()[2]!;
    expect(within(third).getByText("you")).toBeTruthy();
    expect(within(third).queryByText("Касса 1")).toBeNull();
  });

  it("says when the period is empty", async () => {
    renderApp({ route: "/operations", session: ownerSession(), server: logServer({ "GET /entities/operation": () => ({ body: { items: [] } }) }) });
    expect(await screen.findByText("No operations in this period.")).toBeTruthy();
  });
});
