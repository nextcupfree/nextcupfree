import { getAssetPack } from "@nextcupfree/assets";
import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { protocolExampleProgram, renderWithI18n } from "../test-utils.tsx";
import type { ProgramLike } from "../types.ts";
import { StampsAdminView } from "./StampsAdminView.tsx";
import { StampsGuestView } from "./StampsGuestView.tsx";

const program = protocolExampleProgram();
const coffee = getAssetPack("coffee-classic");
if (!coffee) throw new Error("coffee-classic pack is missing");

afterEach(() => {
  vi.restoreAllMocks();
});

const images = () => screen.getByRole("img").querySelectorAll("img");
const sources = () => [...images()].map((img) => img.getAttribute("src"));

describe("StampsGuestView", () => {
  it("balance 0: empty cells and a dimmed reward icon", () => {
    renderWithI18n(<StampsGuestView program={program} balances={{ stamps: 0 }} assetPack={coffee} />, "ru");
    expect(sources()).toEqual([...Array(5).fill(coffee.stamp.empty), coffee.reward]);
    expect(images()[5]?.className).toContain("ncf-stamps__cell--reward");
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("0 из 6 отметок");
    expect(screen.getByText("Ещё 6 отметок до «Бесплатный кофе»")).toBeTruthy();
  });

  it.each([
    [5, "Ещё 1 отметка до «Бесплатный кофе»"],
    [4, "Ещё 2 отметки до «Бесплатный кофе»"],
  ])("balance %i: RU plural of the remaining stamps", (balance, text) => {
    renderWithI18n(<StampsGuestView program={program} balances={{ stamps: balance }} assetPack={coffee} />, "ru");
    expect(screen.getByText(text)).toBeTruthy();
    expect([...images()].filter((img) => img.className.includes("--filled"))).toHaveLength(balance);
  });

  it("RU plural forms for 21 and 5 remaining", () => {
    const long: ProgramLike = { ...program, rewards: [{ id: "r", counter: "stamps", cost: 26 }] };
    const { unmount } = renderWithI18n(<StampsGuestView program={long} balances={{ stamps: 5 }} assetPack={coffee} />, "ru");
    expect(screen.getByText("Ещё 21 отметка до «Награда»")).toBeTruthy();
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("5 из 26 отметок");
    unmount();
    renderWithI18n(<StampsGuestView program={long} balances={{ stamps: 21 }} assetPack={coffee} />, "ru");
    expect(screen.getByText("Ещё 5 отметок до «Награда»")).toBeTruthy();
  });

  it("balance = cost: reward ready (EN)", () => {
    renderWithI18n(<StampsGuestView program={program} balances={{ stamps: 6 }} assetPack={coffee} />);
    expect(screen.getByText("Reward is ready: “Бесплатный кофе”")).toBeTruthy();
    expect(images()[5]?.className).toContain("ncf-stamps__cell--reward-reached");
    expect(screen.getByRole("img").getAttribute("aria-label")).toBe("6 of 6 stamps");
  });

  it("balance > cost: extra stamps on the next card", () => {
    renderWithI18n(<StampsGuestView program={program} balances={{ stamps: 8 }} assetPack={coffee} />);
    expect(screen.getByText("+2 on the next card")).toBeTruthy();
    expect(screen.getByText("Reward is ready: “Бесплатный кофе”")).toBeTruthy();
  });

  it("EN singular for the last stamp", () => {
    renderWithI18n(<StampsGuestView program={program} balances={{ stamps: 5 }} assetPack={coffee} />);
    expect(screen.getByText("1 more stamp to “Бесплатный кофе”")).toBeTruthy();
  });

  it("resolves an unknown asset pack to the default pack", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    renderWithI18n(<StampsGuestView program={{ ...program, assetPack: "nope" }} balances={{ stamps: 1 }} />);
    expect(sources()[0]).toBe(coffee.stamp.filled);
  });

  it("uses the program's pack when no pack is passed", () => {
    const pizza = getAssetPack("pizza-slice");
    renderWithI18n(<StampsGuestView program={{ ...program, assetPack: "pizza-slice" }} balances={{ stamps: 0 }} />);
    expect(sources()[0]).toBe(pizza?.stamp.empty);
  });

  it("falls back to plain balances without a stamps reward", () => {
    renderWithI18n(<StampsGuestView program={{ ...program, rewards: [] }} balances={{ stamps: 3 }} />);
    expect(screen.getByRole("listitem").textContent).toBe("stamps: 3");
  });
});

describe("StampsAdminView", () => {
  it("shows the count, progress and no badge before the reward", () => {
    renderWithI18n(<StampsAdminView program={program} balances={{ stamps: 4 }} />);
    expect(screen.getByText("4 / 6")).toBeTruthy();
    const bar = screen.getByRole("progressbar", { name: "4 of 6 stamps" });
    expect(bar.getAttribute("value")).toBe("4");
    expect(screen.queryByText(/Can redeem/)).toBeNull();
  });

  it("shows the reward badge and extra stamps", () => {
    renderWithI18n(<StampsAdminView program={program} balances={{ stamps: 7 }} />, "ru");
    expect(screen.getByText("6 / 6")).toBeTruthy();
    expect(screen.getByText("+1")).toBeTruthy();
    expect(screen.getByText("Можно списать: Бесплатный кофе")).toBeTruthy();
  });

  it("falls back without a stamps counter", () => {
    renderWithI18n(<StampsAdminView program={{ ...program, counters: {} }} balances={{}} />);
    expect(screen.getByText("No balance yet")).toBeTruthy();
  });
});

describe("expiry line", () => {
  it("shows when the stamps expire in the guest and admin views", () => {
    const expires = { stamps: "2027-01-07T10:00:00Z" };
    const { unmount } = renderWithI18n(<StampsGuestView program={program} balances={{ stamps: 2 }} assetPack={coffee} balanceExpiresAt={expires} />, "ru");
    expect(screen.getByText("Сгорят 7 января")).toBeTruthy();
    unmount();
    renderWithI18n(<StampsAdminView program={program} balances={{ stamps: 2 }} balanceExpiresAt={expires} />);
    expect(screen.getByText("Expire on January 7")).toBeTruthy();
  });
});

describe("tiers on the stamps card", () => {
  const tiers = { basis: "visits" as const, periodDays: 90, levels: [{ id: "silver", threshold: 5, bonusPercent: 50, attrs: { public: { title: "Серебро" } } }] };
  it("the guest and admin views show the tier line when the program has tiers", () => {
    const withTiers: ProgramLike = { ...program, tiers };
    const tier = { level: "silver", value: 6 };
    const { unmount } = renderWithI18n(<StampsGuestView program={withTiers} balances={{ stamps: 1 }} assetPack={coffee} tier={tier} />, "ru");
    expect(screen.getByText("Уровень «Серебро»: +50 % к начислениям")).toBeTruthy();
    unmount();
    renderWithI18n(<StampsAdminView program={withTiers} balances={{ stamps: 1 }} tier={tier} />, "ru");
    expect(screen.getByText("Уровень «Серебро»: +50 % к начислениям")).toBeTruthy();
  });
});


describe("happy hours on the stamps card", () => {
  it("the guest view shows the schedule and the current window when the program has happy hours", () => {
    const happy: ProgramLike = { ...program, happyHours: { windows: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "00:00", to: "24:00", bonusPercent: 100 }] } };
    renderWithI18n(<StampsGuestView program={happy} balances={{ stamps: 1 }} assetPack={coffee} />, "ru");
    expect(screen.getByText("Каждый день 00:00–24:00 · +100 %")).toBeTruthy();
    expect(screen.getByText("Сейчас счастливые часы: +100 % до 24:00")).toBeTruthy();
  });

  it("nothing about happy hours without the block", () => {
    renderWithI18n(<StampsGuestView program={program} balances={{ stamps: 1 }} assetPack={coffee} />, "ru");
    expect(screen.queryByText(/счастливые часы/)).toBeNull();
  });
});
