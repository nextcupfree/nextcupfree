import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { QrCode } from "./QrCode.tsx";

describe("QrCode", () => {
  it("renders a labelled svg with the modules as one path", () => {
    render(<QrCode value="https://nextcupfree.com/q/ABCD2345" label="Register code" />);
    const svg = screen.getByRole("img", { name: "Register code" });
    const path = svg.querySelector("path");
    expect(path?.getAttribute("d")).toMatch(/^M\d+ \d+h1v1h-1z/);
    expect(svg.getAttribute("viewBox")).toMatch(/^0 0 \d+ \d+$/);
  });

  it("changes the matrix when the value changes", () => {
    const { rerender } = render(<QrCode value="A" label="code" />);
    const first = screen.getByRole("img").querySelector("path")?.getAttribute("d");
    rerender(<QrCode value="B" label="code" />);
    expect(screen.getByRole("img").querySelector("path")?.getAttribute("d")).not.toBe(first);
  });
});
