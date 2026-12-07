import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GuestMarker } from "./GuestMarker.tsx";

describe("GuestMarker", () => {
  it("shows the marker in the requested size", () => {
    render(<GuestMarker marker="🦊 47" size="xl" />);
    expect(screen.getByText("🦊 47").className).toBe("ncf-guest-marker ncf-guest-marker--xl");
  });
});
