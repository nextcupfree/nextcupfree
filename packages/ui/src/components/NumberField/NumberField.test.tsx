import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { NumberField } from "./NumberField.tsx";

function Controlled({ initial, integer, onChange }: { initial: number | undefined; integer?: boolean; onChange: (v: number | undefined) => void }) {
  const [value, setValue] = useState(initial);
  return (
    <NumberField
      label="Cost"
      value={value}
      integer={integer ?? true}
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe("NumberField", () => {
  it("reports numbers and undefined when emptied", async () => {
    const onChange = vi.fn();
    render(<Controlled initial={6} onChange={onChange} />);
    const input = screen.getByLabelText("Cost") as HTMLInputElement;
    expect(input.value).toBe("6");
    expect(input.getAttribute("inputmode")).toBe("numeric");
    await userEvent.clear(input);
    expect(onChange).toHaveBeenLastCalledWith(undefined);
    await userEvent.type(input, "12");
    expect(onChange).toHaveBeenLastCalledWith(12);
  });

  it("ignores characters that cannot form an integer", async () => {
    const onChange = vi.fn();
    render(<Controlled initial={undefined} onChange={onChange} />);
    const input = screen.getByLabelText("Cost") as HTMLInputElement;
    await userEvent.type(input, "1a.-5");
    expect(input.value).toBe("15");
    expect(onChange).toHaveBeenLastCalledWith(15);
  });

  it("accepts a decimal comma and keeps the raw text while typing", async () => {
    const onChange = vi.fn();
    render(<Controlled initial={undefined} integer={false} onChange={onChange} />);
    const input = screen.getByLabelText("Cost") as HTMLInputElement;
    await userEvent.type(input, "1,");
    expect(input.value).toBe("1,");
    expect(onChange).toHaveBeenLastCalledWith(1);
    await userEvent.type(input, "5");
    expect(input.value).toBe("1,5");
    expect(onChange).toHaveBeenLastCalledWith(1.5);
  });

  it("shows a new value set from outside", () => {
    const { rerender } = render(<NumberField label="Cost" value={3} onChange={() => {}} />);
    rerender(<NumberField label="Cost" value={7} onChange={() => {}} error="Too big" />);
    const input = screen.getByLabelText("Cost") as HTMLInputElement;
    expect(input.value).toBe("7");
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });
});

describe("NumberField regressions", () => {
  function Coercing({ onChange }: { onChange: (v: number | undefined) => void }) {
    const [value, setValue] = useState(6);
    return (
      <NumberField
        label="Cost"
        value={value}
        onChange={(next) => {
          setValue(next ?? 0);
          onChange(next);
        }}
      />
    );
  }

  it("keeps an emptied field empty while focused even when the parent coerces it", async () => {
    const onChange = vi.fn();
    render(<Coercing onChange={onChange} />);
    const input = screen.getByLabelText("Cost") as HTMLInputElement;
    await userEvent.clear(input);
    expect(input.value).toBe("");
    await userEvent.type(input, "8");
    expect(input.value).toBe("8");
    expect(onChange).toHaveBeenLastCalledWith(8);
  });

  it("shows the parent's value after leaving the field", async () => {
    render(<Coercing onChange={() => {}} />);
    const input = screen.getByLabelText("Cost") as HTMLInputElement;
    await userEvent.clear(input);
    await userEvent.tab();
    expect(input.value).toBe("0");
  });

  it("does not put range attributes on a text input", () => {
    // Range props once rendered as aria-value* on a plain textbox; they are not part of the API.
    const legacyRange = { min: 1, max: 9 } as Record<string, number>;
    render(<NumberField label="Cost" value={1} onChange={() => {}} {...legacyRange} />);
    const input = screen.getByLabelText("Cost");
    expect(input.getAttribute("aria-valuemin")).toBeNull();
    expect(input.getAttribute("aria-valuemax")).toBeNull();
  });

  it("applies an outside change when another field has focus", async () => {
    const { rerender } = render(
      <>
        <NumberField label="Cost" value={3} onChange={() => {}} />
        <input aria-label="Other" />
      </>,
    );
    await userEvent.click(screen.getByLabelText("Other"));
    rerender(
      <>
        <NumberField label="Cost" value={9} onChange={() => {}} />
        <input aria-label="Other" />
      </>,
    );
    expect((screen.getByLabelText("Cost") as HTMLInputElement).value).toBe("9");
  });

  it("keeps typed text during an outside change while focused and shows the new value on blur", async () => {
    const { rerender } = render(<NumberField label="Cost" value={3} onChange={() => {}} />);
    const input = screen.getByLabelText("Cost") as HTMLInputElement;
    await userEvent.click(input);
    rerender(<NumberField label="Cost" value={9} onChange={() => {}} />);
    expect(input.value).toBe("3");
    await userEvent.tab();
    expect(input.value).toBe("9");
  });
});
