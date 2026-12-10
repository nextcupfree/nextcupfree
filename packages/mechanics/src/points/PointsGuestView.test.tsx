import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithI18n } from "../test-utils.tsx";
import type { ProgramLike } from "../types.ts";
import { PointsAdminView } from "./PointsAdminView.tsx";
import { PointsGuestView } from "./PointsGuestView.tsx";

const program: ProgramLike = {
  mechanic: "points",
  counters: { points: { carryOver: true, earn: { basisPoints: 500 }, spend: { maxPercent: 30 }, expireAfterDays: 30 } },
  rewards: [
    { id: "a", counter: "points", cost: 150, attrs: { public: { title: "Капучино" } } },
    { id: "b", counter: "points", cost: 300, attrs: { public: { title: "Десерт" } } },
  ],
};
const expires = { points: "2027-01-07T10:00:00Z" };

describe("PointsGuestView", () => {
  it("shows the balance, the rate, the showcase and the expiry", () => {
    renderWithI18n(<PointsGuestView program={program} balances={{ points: 200 }} balanceExpiresAt={expires} />);
    expect(screen.getByText("200 points")).toBeTruthy();
    expect(screen.getByText("1 point = 1 ₽ off your bill")).toBeTruthy();
    expect(screen.getByText("“Капучино” is yours")).toBeTruthy();
    expect(screen.getByText("100 points more to “Десерт”")).toBeTruthy();
    expect(screen.getAllByRole("progressbar")).toHaveLength(2);
    expect(screen.getByText("Expire on January 7")).toBeTruthy();
  });

  it("speaks Russian, with no discount line or expiry when off", () => {
    const plain: ProgramLike = { ...program, counters: { points: { carryOver: true, earn: { basisPoints: 500 } } } };
    renderWithI18n(<PointsGuestView program={plain} balances={{ points: 1 }} />, "ru");
    expect(screen.getByText("1 балл")).toBeTruthy();
    expect(screen.queryByText(/1 балл = 1 ₽/)).toBeNull();
    expect(screen.queryByText(/Сгорят/)).toBeNull();
    expect(screen.getByText("Ещё 149 баллов до «Капучино»")).toBeTruthy();
  });

  it("falls back without the points counter", () => {
    renderWithI18n(<PointsGuestView program={{ mechanic: "points", counters: { other: {} }, rewards: [] }} balances={{ other: 3 }} />);
    expect(screen.getByText("other: 3")).toBeTruthy();
  });
});

describe("PointsAdminView", () => {
  it("shows the balance, redeemable rewards and the expiry", () => {
    renderWithI18n(<PointsAdminView program={program} balances={{ points: 200 }} balanceExpiresAt={expires} />, "ru");
    expect(screen.getByText("200 баллов")).toBeTruthy();
    expect(screen.getByText("Можно списать: Капучино")).toBeTruthy();
    expect(screen.getByText("Сгорят 7 января")).toBeTruthy();
  });
});

describe("tiers on the points card", () => {
  const tiers = { basis: "receipts" as const, periodDays: 90, levels: [{ id: "gold", threshold: 100_000, bonusPercent: 50, attrs: { public: { title: "Золото" } } }] };
  it("the guest and admin views show the tier line when the program has tiers", () => {
    const withTiers: ProgramLike = { ...program, tiers };
    const tier = { level: null, value: 60_000, next: { level: "gold", threshold: 100_000 } };
    const { unmount } = renderWithI18n(<PointsGuestView program={withTiers} balances={{ points: 10 }} tier={tier} />, "ru");
    expect(screen.getByText(/^До «Золото» ещё 400 ₽$/)).toBeTruthy();
    unmount();
    renderWithI18n(<PointsAdminView program={withTiers} balances={{ points: 10 }} tier={tier} />, "ru");
    expect(screen.getByText(/^До «Золото» ещё 400 ₽$/)).toBeTruthy();
  });
});

describe("happy hours on the points card", () => {
  it("the guest view shows the schedule when the program has happy hours", () => {
    const happy: ProgramLike = { ...program, happyHours: { windows: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "00:00", to: "24:00", bonusPercent: 50 }] } };
    renderWithI18n(<PointsGuestView program={happy} balances={{ points: 10 }} />, "ru");
    expect(screen.getByText("Каждый день 00:00–24:00 · +50 %")).toBeTruthy();
    expect(screen.getByText("Сейчас счастливые часы: +50 % до 24:00")).toBeTruthy();
  });
});
