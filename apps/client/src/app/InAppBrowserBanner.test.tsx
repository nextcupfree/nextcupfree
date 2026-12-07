import { screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderApp } from "../test-utils.tsx";

const telegram = "Mozilla/5.0 (Linux; Android 14; SM-S918B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36 Telegram-Android/11.5.3";

describe("InAppBrowserBanner", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("asks to open the page in a real browser inside Telegram", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(telegram);
    renderApp({ route: "/nope" });
    expect(await screen.findByText("Open this page in Chrome")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
  });

  it("stays hidden in a regular browser", async () => {
    renderApp({ route: "/nope" });
    await screen.findByRole("heading", { name: "Page not found" });
    expect(screen.queryByText("Copy link")).toBeNull();
  });
});
