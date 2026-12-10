import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { renderWithI18n } from "../test-utils.tsx";
import type { ConfigErrors } from "../types.ts";
import { defaultPointsConfig, type PointsConfig } from "./config.ts";
import { PointsConfigEditor } from "./PointsConfigEditor.tsx";

function Harness({ onChange, errors = {}, value = defaultPointsConfig }: { onChange: (c: PointsConfig) => void; errors?: ConfigErrors; value?: PointsConfig }) {
  const [config, setConfig] = useState(value);
  return (
    <PointsConfigEditor
      value={config}
      errors={errors}
      onChange={(next) => {
        setConfig(next);
        onChange(next);
      }}
    />
  );
}

const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.lastCall?.[0] as PointsConfig;

describe("PointsConfigEditor", () => {
  it("edits the cashback percent with decimals", async () => {
    const onChange = vi.fn();
    renderWithI18n(<Harness onChange={onChange} />);
    const field = screen.getByLabelText("Cashback, % of the bill");
    await userEvent.clear(field);
    await userEvent.type(field, "2.5");
    expect(last(onChange).earnPercent).toBe(2.5);
  });

  it("turns the discount off and edits its share", async () => {
    const onChange = vi.fn();
    renderWithI18n(<Harness onChange={onChange} />);
    const share = screen.getByLabelText("Up to % of the bill in points");
    await userEvent.clear(share);
    await userEvent.type(share, "50");
    expect(last(onChange).discount).toEqual({ enabled: true, maxPercent: 50 });
    await userEvent.click(screen.getByRole("switch", { name: "Pay part of the bill with points" }));
    expect(last(onChange).discount.enabled).toBe(false);
    expect(screen.queryByLabelText("Up to % of the bill in points")).toBeNull();
  });

  it("adds, edits and removes rewards", async () => {
    const onChange = vi.fn();
    renderWithI18n(<Harness onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Add a reward" }));
    await userEvent.type(screen.getByLabelText("Reward 1"), "Капучино");
    const cost = screen.getByLabelText("Points for reward 1");
    await userEvent.clear(cost);
    await userEvent.type(cost, "150");
    expect(last(onChange).rewards).toEqual([{ id: "", title: "Капучино", cost: 150 }]);
    await userEvent.click(screen.getByRole("button", { name: "Remove reward 1" }));
    expect(last(onChange).rewards).toEqual([]);
  });

  it("sets and clears the expiry", async () => {
    const onChange = vi.fn();
    renderWithI18n(<Harness onChange={onChange} />);
    const days = screen.getByLabelText("Expiry, days without visits");
    await userEvent.type(days, "180");
    expect(last(onChange).expireAfterDays).toBe(180);
    await userEvent.clear(days);
    expect(last(onChange).expireAfterDays).toBeNull();
  });

  it("shows field errors", () => {
    renderWithI18n(<Harness onChange={() => {}} errors={{ earnPercent: "error.earnPercent", rewards: "error.noWayToSpend" }} />);
    expect(screen.getByText("A number from 0.01 to 100, at most two decimals")).toBeTruthy();
    expect(screen.getByText("Turn on the discount or add a reward: otherwise points cannot be spent")).toBeTruthy();
  });
});
