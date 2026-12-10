import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { protocolExampleProgram, renderWithI18n } from "./test-utils.tsx";
import { TierLine } from "./TierLine.tsx";
import type { ProgramLike, TierLike, TiersLike } from "./types.ts";

const visits: TiersLike = {
  basis: "visits",
  periodDays: 90,
  levels: [
    { id: "silver", threshold: 5, bonusPercent: 50, attrs: { public: { title: "Серебро" } } },
    { id: "gold", threshold: 12, bonusPercent: 100, attrs: { public: { title: "Золото" } } },
  ],
};
const receipts: TiersLike = { basis: "receipts", periodDays: 90, levels: [{ id: "vip", threshold: 500_000, bonusPercent: 20 }] };
const program = (tiers?: TiersLike): ProgramLike => ({ ...protocolExampleProgram(), ...(tiers ? { tiers } : {}) });

describe("TierLine", () => {
  it("below the first level: only the way to it (RU plurals)", () => {
    const { unmount } = renderWithI18n(<TierLine program={program(visits)} tier={{ level: null, value: 2, next: { level: "silver", threshold: 5 } }} />, "ru");
    expect(screen.getByText("До «Серебро» ещё 3 визита")).toBeTruthy();
    expect(screen.queryByText(/Уровень/)).toBeNull();
    unmount();
    renderWithI18n(<TierLine program={program(visits)} tier={{ level: null, value: 0, next: { level: "silver", threshold: 5 } }} />, "ru");
    expect(screen.getByText("До «Серебро» ещё 5 визитов")).toBeTruthy();
  });

  it("a level with its bonus and the next level", () => {
    renderWithI18n(<TierLine program={program(visits)} tier={{ level: "silver", value: 11, next: { level: "gold", threshold: 12 } }} />, "ru");
    expect(screen.getByText("Уровень «Серебро»: +50 % к начислениям")).toBeTruthy();
    expect(screen.getByText("До «Золото» ещё 1 визит")).toBeTruthy();
  });

  it("the top level has no next line (EN)", () => {
    renderWithI18n(<TierLine program={program(visits)} tier={{ level: "gold", value: 20 }} />);
    expect(screen.getByText("“Золото” level: +100% on every accrual")).toBeTruthy();
    expect(screen.queryByText(/more/)).toBeNull();
  });

  it("receipts: the rest in rubles; a level without a title shows its id", () => {
    renderWithI18n(<TierLine program={program(receipts)} tier={{ level: null, value: 349_950, next: { level: "vip", threshold: 500_000 } }} />, "ru");
    expect(screen.getByText(/^До «vip» ещё 1\s500,50 ₽$/)).toBeTruthy();
  });

  it("renders nothing without tiers or without the Customer's tier", () => {
    const { container, unmount } = renderWithI18n(<TierLine program={program()} tier={{ level: null, value: 1 }} />);
    expect(container.textContent).toBe("");
    unmount();
    const other = renderWithI18n(<TierLine program={program(visits)} tier={undefined} />);
    expect(other.container.textContent).toBe("");
  });
});
