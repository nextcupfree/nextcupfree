import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithI18n } from "../../test-utils.tsx";
import { Spinner } from "./Spinner.tsx";

describe("Spinner", () => {
  it("announces the localized loading label", () => {
    renderWithI18n(<Spinner />, { locale: "ru" });
    expect(screen.getByRole("status").getAttribute("aria-label")).toBe("Загрузка…");
  });

  it("uses a custom label", () => {
    renderWithI18n(<Spinner label="Sending" />);
    expect(screen.getByRole("status", { name: "Sending" })).toBeTruthy();
  });
});
