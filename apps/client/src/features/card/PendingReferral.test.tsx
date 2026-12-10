import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { card, cardsState, docsProgram, renderApp } from "../../test-utils.tsx";

const referral = { counter: "stamps", referrerBonus: 2, friendBonus: 1, maxPer30Days: 5 };

describe("PendingReferral", () => {
  it("promises the friend bonus while the referral is pending", async () => {
    const { unmount } = renderApp({
      route: "/cards/bus_1",
      cards: cardsState([card({ referral: { status: "pending" }, programs: [{ ...docsProgram, referral }] })]),
      locale: "ru",
    });
    expect(await screen.findByText("После первой покупки: +1 отметка от друга")).toBeTruthy();
    unmount();
    renderApp({ route: "/cards/bus_1", cards: cardsState([card({ referral: { status: "pending" }, programs: [{ ...docsProgram, referral }] })]) });
    expect(await screen.findByText("After your first purchase: +1 stamp from your friend")).toBeTruthy();
  });

  it("is not shown without a pending referral, a referral program or a friend bonus", async () => {
    const cases = [
      card({ programs: [{ ...docsProgram, referral }] }),
      card({ referral: { status: "pending" } }),
      card({ referral: { status: "pending" }, programs: [{ ...docsProgram, referral: { ...referral, friendBonus: 0 } }] }),
    ];
    for (const c of cases) {
      const { unmount } = renderApp({ route: "/cards/bus_1", cards: cardsState([c]) });
      await screen.findByRole("heading", { name: "Кофейня A" });
      expect(screen.queryByText(/After your first purchase/)).toBeNull();
      unmount();
    }
  });
});
