import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Switch } from "./Switch.tsx";

describe("Switch", () => {
  it("exposes state and toggles", async () => {
    const onChange = vi.fn();
    render(<Switch label="Carry-over" hint="Extra stamps go to the next card" checked={false} onChange={onChange} />);
    const toggle = screen.getByRole("switch", { name: "Carry-over" });
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(toggle.getAttribute("aria-describedby")).toBe(screen.getByText("Extra stamps go to the next card").id);
    await userEvent.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("does not toggle when disabled", async () => {
    const onChange = vi.fn();
    render(<Switch label="Carry-over" checked onChange={onChange} disabled />);
    await userEvent.click(screen.getByRole("switch"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
