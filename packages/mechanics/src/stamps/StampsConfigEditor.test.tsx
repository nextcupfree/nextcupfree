import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { protocolExampleProgram, renderWithI18n } from "../test-utils.tsx";
import type { ConfigErrors } from "../types.ts";
import { fromProgramConfig, type StampsConfig } from "./config.ts";
import { StampsConfigEditor } from "./StampsConfigEditor.tsx";

const initial = fromProgramConfig(protocolExampleProgram());

function Harness({ onChange, errors = {}, value = initial }: { onChange: (c: StampsConfig) => void; errors?: ConfigErrors; value?: StampsConfig }) {
  const [config, setConfig] = useState(value);
  return (
    <StampsConfigEditor
      value={config}
      errors={errors}
      onChange={(next) => {
        setConfig(next);
        onChange(next);
      }}
    />
  );
}

const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.lastCall?.[0] as StampsConfig;

describe("StampsConfigEditor", () => {
  it("edits the reward title and cost", async () => {
    const onChange = vi.fn();
    renderWithI18n(<Harness onChange={onChange} />);
    const title = screen.getByLabelText("Reward");
    await userEvent.clear(title);
    await userEvent.type(title, "Latte");
    expect(last(onChange).reward).toEqual({ id: "free-coffee", title: "Latte", cost: 6 });
    const cost = screen.getByLabelText("Stamps needed for the reward");
    await userEvent.clear(cost);
    await userEvent.type(cost, "8");
    expect(last(onChange).reward.cost).toBe(8);
  });

  it("edits welcome stamps and carry-over", async () => {
    const onChange = vi.fn();
    renderWithI18n(<Harness onChange={onChange} />);
    const welcome = screen.getByLabelText("Welcome stamps");
    await userEvent.clear(welcome);
    await userEvent.type(welcome, "2");
    expect(last(onChange).welcome).toBe(2);
    await userEvent.click(screen.getByRole("switch", { name: "Carry-over" }));
    expect(last(onChange).carryOver).toBe(true);
  });

  it("removes a limit when its field is emptied", async () => {
    const onChange = vi.fn();
    renderWithI18n(<Harness onChange={onChange} />);
    await userEvent.clear(screen.getByLabelText("Max stamps per 24 hours"));
    const config = last(onChange);
    expect("maxPerDay" in config).toBe(false);
    expect(config.maxPerOperation).toBe(3);
    await userEvent.type(screen.getByLabelText("Max stamps per 24 hours"), "4");
    expect(last(onChange).maxPerDay).toBe(4);
  });

  it("stores the pause in minutes: 1.5 hours → 90", async () => {
    const onChange = vi.fn();
    renderWithI18n(<Harness onChange={onChange} />);
    const pause = screen.getByLabelText("Pause between accruals, hours") as HTMLInputElement;
    expect(pause.value).toBe("0");
    await userEvent.clear(pause);
    await userEvent.type(pause, "1,5");
    expect(last(onChange).cooldownMinutes).toBe(90);
    expect(pause.value).toBe("1,5");
  });

  it("shows an existing pause in hours", () => {
    renderWithI18n(<Harness onChange={() => {}} value={{ ...initial, cooldownMinutes: 180 }} />);
    expect((screen.getByLabelText("Pause between accruals, hours") as HTMLInputElement).value).toBe("3");
  });

  it("selects an asset pack with localized titles", async () => {
    const onChange = vi.fn();
    renderWithI18n(<Harness onChange={onChange} />, "ru");
    expect((screen.getByRole("radio", { name: "Классические чашки" }) as HTMLInputElement).checked).toBe(true);
    await userEvent.click(screen.getByRole("radio", { name: "Пицца" }));
    expect(last(onChange).assetPack).toBe("pizza-slice");
  });

  it("shows the asset pack titles in German", () => {
    renderWithI18n(<Harness onChange={() => {}} />, "de");
    expect((screen.getByRole("radio", { name: "Klassische Tassen" }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole("radio", { name: "Pizza" })).toBeTruthy();
  });

  it("shows field errors linked to the inputs", () => {
    renderWithI18n(
      <Harness onChange={() => {}} errors={{ welcome: "error.welcome", "reward.title": "error.required", assetPack: "error.assetPack" }} />,
    );
    const welcome = screen.getByLabelText("Welcome stamps");
    expect(welcome.getAttribute("aria-invalid")).toBe("true");
    const describedBy = welcome.getAttribute("aria-describedby")?.split(" ") ?? [];
    expect(describedBy).toContain(screen.getByText("A whole number from 0, less than the reward cost").id);
    expect(screen.getByLabelText("Reward").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("Choose an image set")).toBeTruthy();
  });

  it("has no auto-restart option", () => {
    renderWithI18n(<Harness onChange={() => {}} />);
    expect(screen.getAllByRole("switch")).toHaveLength(1);
  });
});

describe("StampsConfigEditor regressions", () => {
  it("lets the owner clear and retype the reward cost", async () => {
    const onChange = vi.fn();
    renderWithI18n(<Harness onChange={onChange} />);
    const cost = screen.getByLabelText("Stamps needed for the reward") as HTMLInputElement;
    await userEvent.clear(cost);
    expect(cost.value).toBe("");
    await userEvent.type(cost, "8");
    expect(cost.value).toBe("8");
    expect(last(onChange).reward.cost).toBe(8);
  });

  it("keeps two editors on one page independent", () => {
    renderWithI18n(
      <>
        <Harness onChange={() => {}} />
        <Harness onChange={() => {}} value={{ ...initial, assetPack: "pizza-slice" }} />
      </>,
    );
    const [first, second] = screen.getAllByRole("radio", { name: "Classic cups" }) as HTMLInputElement[];
    expect(first?.name).not.toBe(second?.name);
    expect(first?.checked).toBe(true);
    const pizzas = screen.getAllByRole("radio", { name: "Pizza" }) as HTMLInputElement[];
    expect(pizzas[1]?.checked).toBe(true);
  });

  it("keeps a decimal pause after leaving the field", async () => {
    const onChange = vi.fn();
    renderWithI18n(<Harness onChange={onChange} />);
    const pause = screen.getByLabelText("Pause between accruals, hours") as HTMLInputElement;
    await userEvent.clear(pause);
    expect(pause.value).toBe("");
    await userEvent.type(pause, "0,33");
    await userEvent.tab();
    expect(last(onChange).cooldownMinutes).toBe(20);
    expect(pause.value).toBe("0,33");
  });

  it("shows the stored pause after typing more precision than minutes allow", async () => {
    const onChange = vi.fn();
    renderWithI18n(<Harness onChange={onChange} />);
    const pause = screen.getByLabelText("Pause between accruals, hours") as HTMLInputElement;
    await userEvent.clear(pause);
    await userEvent.type(pause, "0,334");
    await userEvent.tab();
    expect(last(onChange).cooldownMinutes).toBe(20);
    expect(Number(pause.value.replace(",", "."))).toBe(0.33);
  });

  it("shows 0 in an emptied required field after leaving it, with the value saved as 0", async () => {
    const onChange = vi.fn();
    renderWithI18n(<Harness onChange={onChange} />);
    const welcome = screen.getByLabelText("Welcome stamps") as HTMLInputElement;
    await userEvent.clear(welcome);
    expect(welcome.value).toBe("");
    await userEvent.tab();
    expect(welcome.value).toBe("0");
    expect(last(onChange).welcome).toBe(0);
  });
});

