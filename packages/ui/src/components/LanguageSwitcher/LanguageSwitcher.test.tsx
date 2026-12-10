import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithI18n } from "../../test-utils.tsx";
import { LanguageSwitcher } from "./LanguageSwitcher.tsx";

describe("LanguageSwitcher", () => {
  it("is a select listing every language by its own name, the current one selected", () => {
    renderWithI18n(<LanguageSwitcher />, { locale: "kk" });
    const select = screen.getByRole("combobox", { name: "Тіл" }) as HTMLSelectElement;
    const options = Array.from(select.options);
    expect(options.map((o) => o.textContent)).toEqual(["Русский", "English", "Қазақша", "Oʻzbekcha", "Deutsch"]);
    expect(options.map((o) => o.value)).toEqual(["ru", "en", "kk", "uz", "de"]);
    expect(options.map((o) => o.lang)).toEqual(["ru", "en", "kk", "uz", "de"]);
    expect(select.value).toBe("kk");
  });

  it("asks the app to switch when another language is picked", async () => {
    const onLocaleChange = vi.fn();
    renderWithI18n(<LanguageSwitcher />, { locale: "ru", onLocaleChange });
    const select = screen.getByRole("combobox", { name: "Язык" });
    await userEvent.selectOptions(select, "Deutsch");
    expect(onLocaleChange).toHaveBeenCalledExactlyOnceWith("de");
  });

  it("labels the select in the current language", () => {
    renderWithI18n(<LanguageSwitcher />, { locale: "de" });
    expect((screen.getByRole("combobox", { name: "Sprache" }) as HTMLSelectElement).value).toBe("de");
  });
});
