import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { docsProgram, renderWithProviders } from "../test-utils.tsx";
import { OfferFields } from "./OfferFields.tsx";
import type { OfferForm, OfferProgram } from "./offer-terms.ts";

const start: OfferForm = { counter: "stamps", amount: 1, validDays: 7 };

/** `change` is what the parent does with an emitted value before it comes back. */
function Parent({ onChange = () => {}, change = (f) => f, program = docsProgram() }: { onChange?: (f: OfferForm) => void; change?: (f: OfferForm) => OfferForm; program?: OfferProgram }) {
  const [value, setValue] = useState(start);
  return (
    <OfferFields
      value={value}
      program={program}
      onChange={(next) => {
        const changed = change(next);
        setValue(changed);
        onChange(changed);
      }}
    />
  );
}
const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

describe("OfferFields", () => {
  it("previews the line and explains the limit of the bonus", async () => {
    renderWithProviders(<Parent />);
    expect(screen.getByText(/^Bonus \+1 with your purchase\. Last day: /)).toBeTruthy();
    await userEvent.clear(input("Bonus size"));
    expect(input("Bonus size").value).toBe("");
    expect(screen.queryByText(/^Bonus \+/)).toBeNull();
    await userEvent.type(input("Bonus size"), "6");
    expect(input("Bonus size").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText(/from 1 to 5: the bonus is less than the cheapest reward/)).toBeTruthy();
  });

  it("keeps the typed numbers under a parent that turns an emptied field into 0", async () => {
    const onChange = vi.fn();
    renderWithProviders(<Parent onChange={onChange} change={(f) => ({ ...f, amount: f.amount ?? 0, validDays: f.validDays ?? 0 })} />);
    for (const [label, typed] of [["Bonus size", "3"], ["Days to use it", "14"]] as const) {
      await userEvent.clear(input(label));
      expect(input(label).value).toBe("");
      await userEvent.type(input(label), typed);
      expect(input(label).value).toBe(typed);
      await userEvent.tab();
      expect(input(label).value).toBe(typed);
    }
    expect(onChange.mock.calls.at(-1)?.[0]).toEqual({ counter: "stamps", amount: 3, validDays: 14 });
  });

  it("says that a reward of 1 leaves no room for a bonus", () => {
    renderWithProviders(<Parent program={docsProgram({ rewards: [{ id: "r", counter: "stamps", cost: 1 }] })} />);
    expect(screen.getByText(/The cheapest reward costs 1/)).toBeTruthy();
  });

  it("offers a choice only between several counters", async () => {
    const { unmount } = renderWithProviders(<Parent />);
    expect(screen.queryByLabelText("Bonus counter")).toBeNull();
    unmount();
    const onChange = vi.fn();
    renderWithProviders(<Parent onChange={onChange} program={docsProgram({ counters: { stamps: {}, points: {} } })} />);
    await userEvent.selectOptions(screen.getByLabelText("Bonus counter"), "points");
    expect(onChange.mock.calls.at(-1)?.[0]).toMatchObject({ counter: "points" });
  });
});
