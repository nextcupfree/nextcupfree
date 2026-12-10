import { act, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { card, cardsState, customer, fakeServer, renderWithProviders, sseResponse } from "../test-utils.tsx";
import { useCard } from "./cards-store.tsx";
import { eventActions } from "./useGuestEvents.ts";

function Balance() {
  const current = useCard("bus_1");
  return <span>balance {current?.customer.balances["prg_1"]?.["stamps"] ?? "-"}</span>;
}

describe("guest events", () => {
  it("applies accrual.created to the card", async () => {
    const server = fakeServer({
      "GET /guest/events": () =>
        sseResponse([{ id: "1", type: "accrual.created", data: { operation: {}, balance: 4, customer: customer({ balances: { prg_1: { stamps: 4 } } }) } }]),
    });
    renderWithProviders(<Balance />, { server, cards: cardsState([card()]) });
    expect(screen.getByText("balance 3")).toBeTruthy();
    await waitFor(() => expect(screen.getByText("balance 4")).toBeTruthy());
  });

  it("does not connect without cards", async () => {
    const server = fakeServer();
    renderWithProviders(<Balance />, { server, cards: cardsState([]) });
    await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    expect(server.find("GET /guest/events")).toHaveLength(0);
  });

  it("stops after a fatal error instead of reconnecting", async () => {
    const server = fakeServer();
    renderWithProviders(<Balance />, { server, cards: cardsState([card()]) });
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    expect(server.find("GET /guest/events")).toHaveLength(1);
  });

  it("maps a Survey reward operation to its settlement, not to a staff accrual", () => {
    const guest = customer();
    const event = { type: "accrual.created", data: { operation: { kind: "survey", programId: "prg_1" }, balance: 5, customer: guest } } as never;
    expect(eventActions(event)).toEqual([
      { type: "customer", customer: guest },
      { type: "surveyRewarded", customerId: "cus_1", programId: "prg_1" },
    ]);
  });
});
