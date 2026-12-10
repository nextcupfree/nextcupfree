import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fallbackMechanic } from "./fallback/index.ts";
import { resolveMechanic } from "./registry.ts";
import { renderWithI18n } from "./test-utils.tsx";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("resolveMechanic", () => {
  it("returns the fallback for an unknown type and warns", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(resolveMechanic("visits")).toBe(fallbackMechanic);
    expect(resolveMechanic("toString")).toBe(fallbackMechanic);
    expect(warn).toHaveBeenCalledWith("[mechanics] unknown mechanic", { type: "visits" });
  });
});

describe("fallbackMechanic", () => {
  const program = { mechanic: "points", counters: { points: {}, visits: {} }, rewards: [] };

  it("lists every counter with its balance", () => {
    const { GuestView } = fallbackMechanic;
    renderWithI18n(<GuestView program={program} balances={{ points: 120 }} />);
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual(["points: 120", "visits: 0"]);
  });

  it("renders a program without counters", () => {
    const { AdminView } = fallbackMechanic;
    renderWithI18n(<AdminView program={{ mechanic: "x", counters: {}, rewards: [] }} balances={{}} />, "ru");
    expect(screen.getByText("Баланса пока нет")).toBeTruthy();
  });

  it("does not edit the program", () => {
    const { ConfigEditor } = fallbackMechanic;
    renderWithI18n(<ConfigEditor value={program} onChange={() => {}} errors={{}} />);
    expect(screen.getByRole("status").textContent).toBe("This program type cannot be edited here.");
    expect(fallbackMechanic.toProgramConfig(fallbackMechanic.fromProgramConfig(program), program)).toBe(program);
  });
});

describe("registry", () => {
  it("resolves the stamps mechanic", async () => {
    const { stamps } = await import("./index.ts");
    expect(resolveMechanic("stamps")).toBe(stamps);
    expect(stamps.validateConfig(stamps.defaultConfig)).toEqual({ "reward.title": "error.required" });
  });

  it("resolves the points mechanic with its units and reminder kinds", async () => {
    const { points, stamps } = await import("./index.ts");
    expect(resolveMechanic("points")).toBe(points);
    expect(points.validateConfig(points.defaultConfig)).toEqual({});
    expect(points.reminderKinds).toEqual(["rewardWaiting", "winBack", "expiring"]);
    expect(stamps.reminderKinds).toEqual(["almostThere", "rewardWaiting", "winBack", "expiring"]);
    expect(points.unitsKey).toBe("units.points");
  });
});
