import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Notice } from "./Notice.tsx";

describe("Notice", () => {
  it("uses role=alert for errors", () => {
    render(<Notice tone="error" title="Failed">Try again</Notice>);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("FailedTry again");
  });

  it.each(["info", "success", "warning"] as const)("uses role=status for %s", (tone) => {
    render(<Notice tone={tone}>Note</Notice>);
    expect(screen.getByRole("status").className).toContain(`ncf-notice--${tone}`);
  });
});
