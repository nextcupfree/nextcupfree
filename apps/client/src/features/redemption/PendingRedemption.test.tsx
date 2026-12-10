import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { act } from "@testing-library/react";
import { useCardsActions } from "../../shared/cards-store.tsx";
import { PendingRedemption } from "./PendingRedemption.tsx";
import { afterEach, describe, expect, it, vi } from "vitest";
import { card, cardsState, customer, errorBody, fakeServer, pointsProgram, renderApp, sseResponse } from "../../test-utils.tsx";
import type { Redemption } from "../../shared/types.ts";

function redemption(status: Redemption["status"], overrides: Partial<Redemption> = {}): Redemption {
  return {
    id: "rdm_1",
    customerId: "cus_1",
    programId: "prg_1",
    kind: "reward",
    rewardId: "free-coffee",
    counter: "stamps",
    cost: 6,
    status,
    requestedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
    ...overrides,
  };
}

const ready = card({ customer: customer({ pushReady: true, balances: { prg_1: { stamps: 6 } } }), marketingConsent: true });

const pointsCard = card({ customer: customer({ pushReady: true, balances: { prg_1: { points: 500 } } }), programs: [pointsProgram], marketingConsent: true });
function discount(status: Redemption["status"]): Redemption {
  const { rewardId: _reward, ...rest } = redemption(status, { kind: "discount", counter: "points", cost: 240, receiptAmount: 80000 });
  return rest;
}

describe("PendingRedemption: points", () => {
  it("asks to confirm a points discount", async () => {
    renderApp({ route: "/cards/bus_1", cards: cardsState([pointsCard], { redemptions: { cus_1: discount("pending") } }) });
    expect(await screen.findByText("We sent you a notification. Tap it to confirm 240 ₽ off a 800 ₽ bill with points.")).toBeTruthy();
  });

  it("asks to confirm a reward for points in points", async () => {
    const reward = redemption("pending", { rewardId: "reward-1", counter: "points", cost: 150 });
    renderApp({ route: "/cards/bus_1", cards: cardsState([pointsCard], { redemptions: { cus_1: reward } }), locale: "ru" });
    expect(await screen.findByText("Мы отправили уведомление. Нажмите на него, чтобы подтвердить списание на «Капучино»: 150 баллов.")).toBeTruthy();
  });

  it("shows a confirmed discount", async () => {
    renderApp({ route: "/cards/bus_1", cards: cardsState([pointsCard], { redemptions: { cus_1: discount("confirmed") } }) });
    expect(await screen.findByText("Discount confirmed: 240 ₽ off a 800 ₽ bill with points. Show this screen to the cashier.")).toBeTruthy();
  });
});

describe("PendingRedemption", () => {
  it("shows the waiting banner and resends with a cooldown", async () => {
    const server = fakeServer({ "POST /commands/redemption.resend": () => ({ body: { redemption: redemption("pending") } }) });
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([ready], { redemptions: { cus_1: redemption("pending") } }) });
    expect(await screen.findByText("We sent you a notification. Tap it to confirm redeeming 6 stamps for “Бесплатный кофе”.")).toBeTruthy();
    expect(screen.getByText(/[45]:\d\d left/)).toBeTruthy();
    const resend = screen.getByRole("button", { name: "Send again" }) as HTMLButtonElement;
    await userEvent.click(resend);
    expect(await screen.findByText("Sent again.")).toBeTruthy();
    expect(server.find("POST /commands/redemption.resend")[0]?.body).toEqual({ redemptionId: "rdm_1" });
    expect(resend.disabled).toBe(true);
  });

  it("explains PUSH_REQUIRED on resend", async () => {
    const server = fakeServer({ "POST /commands/redemption.resend": () => ({ status: 409, body: errorBody("PUSH_REQUIRED") }) });
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([ready], { redemptions: { cus_1: redemption("pending") } }) });
    await userEvent.click(await screen.findByRole("button", { name: "Send again" }));
    expect(await screen.findByText("Notifications do not work on this device. Turn them on again on the card.")).toBeTruthy();
  });

  it("switches to success when the guest event stream reports the confirmation", async () => {
    const server = fakeServer({
      "GET /guest/events": () =>
        sseResponse([
          { id: "1", type: "redemption.requested", data: { redemption: redemption("pending"), customer: ready.customer } },
          { id: "2", type: "redemption.confirmed", data: { redemption: redemption("confirmed"), customer: customer({ pushReady: true, balances: { prg_1: { stamps: 0 } } }), balance: 0 } },
        ]),
    });
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([ready]) });
    await waitFor(() => expect(screen.getByText("Redemption confirmed: “Бесплатный кофе”. Show this screen to the cashier.")).toBeTruthy());
  });

  it("reports an expired redemption and can be dismissed", async () => {
    renderApp({ route: "/cards/bus_1", cards: cardsState([ready], { redemptions: { cus_1: redemption("expired") } }) });
    expect(await screen.findByText("The redemption was cancelled.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("The redemption was cancelled.")).toBeNull();
  });

  describe("ended redemption", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("hides the cancelled notice by itself after a while", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      renderApp({ route: "/cards/bus_1", cards: cardsState([ready], { redemptions: { cus_1: redemption("cancelled") } }) });
      expect(await screen.findByText("The redemption was cancelled.")).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(10_000);
      });
      expect(screen.queryByText("The redemption was cancelled.")).toBeNull();
    });

    it("restarts the timer when another redemption ends", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      function Harness() {
        const { dispatch } = useCardsActions();
        return (
          <>
            <PendingRedemption card={ready} />
            <button type="button" onClick={() => dispatch({ type: "redemption", redemption: redemption("expired", { id: "rdm_2" }) })}>
              next
            </button>
          </>
        );
      }
      renderApp({ route: "/h", cards: cardsState([ready], { redemptions: { cus_1: redemption("cancelled") } }), routes: [{ path: "/h", element: <Harness /> }] });
      expect(await screen.findByText("The redemption was cancelled.")).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      act(() => {
        screen.getByRole("button", { name: "next" }).click();
      });
      act(() => {
        vi.advanceTimersByTime(5_000);
      });
      expect(screen.getByText("The redemption was cancelled.")).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(3_000);
      });
      expect(screen.queryByText("The redemption was cancelled.")).toBeNull();
    });

    it("keeps the confirmed notice until closed", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      renderApp({ route: "/cards/bus_1", cards: cardsState([ready], { redemptions: { cus_1: redemption("confirmed") } }) });
      expect(await screen.findByText(/Redemption confirmed/)).toBeTruthy();
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(screen.queryByText(/Redemption confirmed/)).toBeTruthy();
    });
  });
});
