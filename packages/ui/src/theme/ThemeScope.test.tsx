import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeScope } from "./ThemeScope.tsx";

afterEach(() => {
  vi.restoreAllMocks();
});

const root = (container: HTMLElement) => container.firstElementChild as HTMLElement;

describe("ThemeScope", () => {
  it("renders the token root without overrides by default", () => {
    const { container } = render(<ThemeScope>x</ThemeScope>);
    expect(root(container).className).toBe("ncf-root");
    expect(root(container).getAttribute("data-color-scheme")).toBeNull();
    expect(root(container).style.getPropertyValue("--ncf-color-accent")).toBe("");
  });

  it("applies a valid brand color", () => {
    const { container } = render(<ThemeScope accentColor="#6B3E26" colorScheme="dark" />);
    expect(root(container).style.getPropertyValue("--ncf-color-accent")).toBe("#6b3e26");
    expect(root(container).style.getPropertyValue("--ncf-color-on-accent")).toBe("#ffffff");
    expect(root(container).getAttribute("data-color-scheme")).toBe("dark");
  });

  it.each(["#FFFF00", "red", "#12345"])("keeps the defaults for %j and warns", (accentColor) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { container } = render(<ThemeScope accentColor={accentColor} />);
    expect(root(container).style.getPropertyValue("--ncf-color-accent")).toBe("");
    expect(warn).toHaveBeenCalledWith("[ui/theme] accent color rejected");
  });
});
