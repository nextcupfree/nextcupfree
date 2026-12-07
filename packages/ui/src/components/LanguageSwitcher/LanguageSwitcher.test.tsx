import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithI18n } from "../../test-utils.tsx";
import { LanguageSwitcher } from "./LanguageSwitcher.tsx";

describe("LanguageSwitcher", () => {
  it("marks the current language and asks to switch", async () => {
    const onLocaleChange = vi.fn();
    renderWithI18n(<LanguageSwitcher />, { locale: "ru", onLocaleChange });
    expect(screen.getByRole("radiogroup", { name: "Язык" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Русский" }).getAttribute("aria-checked")).toBe("true");
    await userEvent.click(screen.getByRole("radio", { name: "Русский" }));
    expect(onLocaleChange).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("radio", { name: "English" }));
    expect(onLocaleChange).toHaveBeenCalledWith("en");
  });
});
