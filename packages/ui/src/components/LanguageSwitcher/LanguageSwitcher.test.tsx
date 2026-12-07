import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithI18n } from "../../test-utils.tsx";
import { LanguageSwitcher } from "./LanguageSwitcher.tsx";

describe("LanguageSwitcher", () => {
  it("is a group of toggle buttons marking the current language", async () => {
    const onLocaleChange = vi.fn();
    renderWithI18n(<LanguageSwitcher />, { locale: "ru", onLocaleChange });
    expect(screen.getByRole("group", { name: "Язык" })).toBeTruthy();
    expect(screen.queryByRole("radio")).toBeNull();
    const russian = screen.getByRole("button", { name: "Русский" });
    expect(russian.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "English" }).getAttribute("aria-pressed")).toBe("false");
    await userEvent.click(russian);
    expect(onLocaleChange).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "English" }));
    expect(onLocaleChange).toHaveBeenCalledWith("en");
  });
});
