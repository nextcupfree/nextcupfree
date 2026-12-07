import { act, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { rememberedRegister, rememberRegister } from "../../shared/current-register.ts";
import { customer, errorBody, fakeServer, feedScan, filterOf, ownerSession, redemption, renderWithProviders, sseResponse } from "../../test-utils.tsx";
import { redemptionKey } from "./feed-store.ts";
import { useRegisterFeed } from "./useRegisterFeed.ts";

function Probe() {
  const { state, loadError } = useRegisterFeed("reg_1");
  const c = state.customers["cus_1"];
  return (
    <>
      <p>scans {state.scans.length}</p>
      <p>balance {c?.balances["prg_1"]?.["stamps"] ?? "-"}</p>
      <p>redemption {state.redemptions[redemptionKey("cus_1", "prg_1")]?.status ?? "-"}</p>
      <p>connection {state.connection}</p>
      {loadError ? <p>load failed</p> : null}
    </>
  );
}

describe("useRegisterFeed", () => {
  it("loads the feed and pending Redemptions of this Register", async () => {
    const server = fakeServer({
      "GET /registers/reg_1/scans": () => ({ body: { items: [feedScan()] } }),
      "GET /entities/redemption": () => ({ body: { items: [redemption()] } }),
    });
    renderWithProviders(<Probe />, { server, session: ownerSession() });
    expect(await screen.findByText("scans 1")).toBeTruthy();
    expect(screen.getByText("redemption pending")).toBeTruthy();
    expect(filterOf(server.find("GET /entities/redemption")[0]!)).toEqual([
      { field: "registerId", op: "eq", value: "reg_1" },
      { field: "status", op: "eq", value: "pending" },
    ]);
  });

  it("applies live scans and accruals", async () => {
    const server = fakeServer({
      "GET /registers/reg_1/scans": () => ({ body: { items: [] } }),
      "GET /registers/reg_1/events": () =>
        sseResponse([
          { id: "1", type: "scan.created", data: feedScan() },
          { id: "2", type: "accrual.created", data: { operation: {}, balance: 4, customer: customer({ balances: { prg_1: { stamps: 4 } } }) } },
        ]),
    });
    renderWithProviders(<Probe />, { server, session: ownerSession() });
    await waitFor(() => expect(screen.getByText("balance 4")).toBeTruthy());
    expect(screen.getByText("scans 1")).toBeTruthy();
  });

  it("marks the connection lost after a fatal error and does not loop", async () => {
    const server = fakeServer({ "GET /registers/reg_1/scans": () => ({ body: { items: [] } }) });
    renderWithProviders(<Probe />, { server, session: ownerSession() });
    expect(await screen.findByText("connection lost")).toBeTruthy();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(server.find("GET /registers/reg_1/events")).toHaveLength(1);
  });

  it("forgets a Register the Staff member cannot open", async () => {
    rememberRegister("reg_1");
    const server = fakeServer({ "GET /registers/reg_1/scans": () => ({ status: 403, body: errorBody("FORBIDDEN") }) });
    renderWithProviders(<Probe />, { server, session: ownerSession() });
    expect(await screen.findByText("load failed")).toBeTruthy();
    expect(rememberedRegister()).toBeNull();
  });
});
