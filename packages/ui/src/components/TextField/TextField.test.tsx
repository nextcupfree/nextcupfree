import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { TextField } from "./TextField.tsx";

function Controlled({ onChange }: { onChange: (value: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <TextField
      label="Reward"
      value={value}
      hint="Shown to guests"
      onChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    />
  );
}

describe("TextField", () => {
  it("links the label and hint and reports typed text", async () => {
    const onChange = vi.fn();
    render(<Controlled onChange={onChange} />);
    const input = screen.getByLabelText("Reward");
    expect(input.getAttribute("aria-describedby")).toBe(screen.getByText("Shown to guests").id);
    expect(input.getAttribute("aria-invalid")).toBeNull();
    await userEvent.type(input, "Coffee");
    expect(onChange).toHaveBeenLastCalledWith("Coffee");
  });

  it("marks the input invalid and describes it with the error", () => {
    render(<TextField label="Reward" value="" onChange={() => {}} hint="Hint" error="Required" />);
    const input = screen.getByLabelText("Reward");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    const ids = input.getAttribute("aria-describedby")?.split(" ") ?? [];
    expect(ids).toEqual([screen.getByText("Hint").id, screen.getByText("Required").id]);
  });
});
