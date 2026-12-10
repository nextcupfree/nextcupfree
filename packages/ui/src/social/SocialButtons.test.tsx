import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithI18n } from "../test-utils.tsx";
import { socialProviderLabel } from "./messages.ts";
import { SocialButtons } from "./SocialButtons.tsx";

// The visible name; the round mark beside it is decorative.
const nameOf = (button: HTMLElement) => button.querySelector(".ncf-social__name")?.textContent;

describe("SocialButtons", () => {
  it("shows one button per provider in the language's order", () => {
    renderWithI18n(<SocialButtons providers={["telegram", "yandex", "vk"]} label="Sign in with" onSelect={() => {}} />, { locale: "ru" });
    const names = screen.getAllByRole("button").map(nameOf);
    expect(names).toEqual(["Яндекс ID", "VK ID", "Telegram"]);
    expect(screen.getByRole("group", { name: "Sign in with" })).toBeTruthy();
  });

  it("labels providers in English", () => {
    renderWithI18n(<SocialButtons providers={["yandex", "vk", "telegram"]} label="Sign in with" onSelect={() => {}} />);
    expect(screen.getAllByRole("button").map(nameOf)).toEqual(["Telegram", "Yandex ID", "VK ID"]);
  });

  it("shows Google and Apple with their marks", () => {
    const { container } = renderWithI18n(
      <SocialButtons providers={["apple", "google", "yandex"]} label="Sign in with" onSelect={() => {}} />,
      { locale: "ru" },
    );
    expect(screen.getAllByRole("button").map(nameOf)).toEqual(["Яндекс ID", "Google", "Apple"]);
    expect(screen.getByRole("button", { name: "Apple" })).toBeTruthy();
    const marks = container.querySelectorAll("svg.ncf-social__mark");
    expect(marks).toHaveLength(3);
    for (const mark of marks) expect(mark.getAttribute("aria-hidden")).toBe("true");
    // Brand marks are drawn, not lettered.
    expect(marks[1]?.querySelector("path")).toBeTruthy();
    expect(marks[2]?.querySelector("path")).toBeTruthy();
  });

  it("renders nothing without providers", () => {
    const { container } = renderWithI18n(<SocialButtons providers={[]} label="x" onSelect={() => {}} />);
    expect(container.innerHTML).toBe("");
  });

  it("reports the pressed provider", async () => {
    const onSelect = vi.fn();
    renderWithI18n(<SocialButtons providers={["vk"]} label="x" onSelect={onSelect} />);
    await userEvent.click(screen.getByRole("button", { name: "VK ID" }));
    expect(onSelect).toHaveBeenCalledWith("vk");
  });

  it("disables every button while one is busy", async () => {
    const onSelect = vi.fn();
    renderWithI18n(<SocialButtons providers={["telegram", "vk"]} busy="vk" label="x" onSelect={onSelect} />);
    for (const b of screen.getAllByRole("button")) expect((b as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("button", { name: "VK ID" }).getAttribute("aria-busy")).toBe("true");
  });

  it("names providers outside React", () => {
    expect(socialProviderLabel("yandex", "ru")).toBe("Яндекс ID");
    expect(socialProviderLabel("yandex", "en")).toBe("Yandex ID");
    expect(socialProviderLabel("telegram", "ru")).toBe("Telegram");
    expect(socialProviderLabel("google", "ru")).toBe("Google");
    expect(socialProviderLabel("apple", "en")).toBe("Apple");
  });
});
