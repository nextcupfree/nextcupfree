import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leaveTo } from "../../shared/leave.ts";
import { card, cardsState, fakeServer, meta, renderApp } from "../../test-utils.tsx";

vi.mock("../../shared/leave.ts", () => ({ leaveTo: vi.fn() }));

const withProviders = { ...meta, socialProviders: ["telegram", "yandex", "vk"] };

describe("«Link an account» on the card", () => {
  afterEach(() => vi.mocked(leaveTo).mockClear());

  it("is hidden while the server enables no provider", async () => {
    renderApp({ route: "/cards/bus_1", cards: cardsState([card()]) });
    await screen.findByRole("heading", { name: "Кофейня A" });
    expect(screen.queryByRole("heading", { name: "Link an account" })).toBeNull();
  });

  it("starts at the provider and comes back to this card", async () => {
    const server = fakeServer({
      "GET /meta": () => ({ body: withProviders }),
      "GET /guest/recovery": () => ({ body: { passkeys: [], social: [] } }),
      "POST /guest/recovery/social/telegram/start": () => ({ body: { authorizeUrl: "https://oauth.telegram.org/auth?x=1", expiresAt: "2026-12-10T10:10:00Z" } }),
    });
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([card()]) });
    expect(await screen.findByRole("heading", { name: "Link an account" })).toBeTruthy();
    expect(screen.getByText("So you don't lose your cards when you change phones")).toBeTruthy();
    await userEvent.click(await screen.findByRole("button", { name: "Telegram" }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith("https://oauth.telegram.org/auth?x=1"));
    expect(server.find("POST /guest/recovery/social/telegram/start")[0]?.body).toEqual({ returnTo: "/cards/bus_1" });
  });

  it("shows the linked account instead of the buttons", async () => {
    const server = fakeServer({
      "GET /meta": () => ({ body: withProviders }),
      "GET /guest/recovery": () => ({ body: { passkeys: [], social: [{ provider: "yandex", linkedAt: "2026-12-01T10:00:00Z" }] } }),
    });
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([card()]) });
    expect(await screen.findByText("Account linked: Yandex ID")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Telegram" })).toBeNull();
    // Unlinking lives in the settings.
    expect(screen.getByRole("link", { name: "Manage in settings" }).getAttribute("href")).toBe("/settings#recovery");
  });

  it("names the linked account and the settings link in Russian", async () => {
    const server = fakeServer({
      "GET /meta": () => ({ body: withProviders }),
      "GET /guest/recovery": () => ({ body: { passkeys: [], social: [{ provider: "vk", linkedAt: "2026-12-01T10:00:00Z" }] } }),
    });
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([card()]), locale: "ru" });
    expect(await screen.findByText("Кабинет привязан: VK ID")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Управлять в настройках" }).getAttribute("href")).toBe("/settings#recovery");
  });

  it("orders Yandex ID and VK ID first in Russian", async () => {
    const server = fakeServer({
      "GET /meta": () => ({ body: withProviders }),
      "GET /guest/recovery": () => ({ body: { passkeys: [], social: [] } }),
    });
    renderApp({ route: "/cards/bus_1", server, cards: cardsState([card()]), locale: "ru" });
    expect(await screen.findByRole("heading", { name: "Привязать кабинет" })).toBeTruthy();
    const group = await screen.findByRole("group", { name: "Привязать кабинет" });
    expect([...group.querySelectorAll(".ncf-social__name")].map((n) => n.textContent)).toEqual(["Яндекс ID", "VK ID", "Telegram"]);
  });

  it("shows Google and Apple in the language's order", async () => {
    const five = { ...meta, socialProviders: ["telegram", "yandex", "vk", "google", "apple"] };
    const names = async (locale: "en" | "ru", heading: string) => {
      const server = fakeServer({ "GET /meta": () => ({ body: five }), "GET /guest/recovery": () => ({ body: { passkeys: [], social: [] } }) });
      const view = renderApp({ route: "/cards/bus_1", server, cards: cardsState([card()]), locale });
      const group = await screen.findByRole("group", { name: heading });
      const out = [...group.querySelectorAll(".ncf-social__name")].map((n) => n.textContent);
      view.unmount();
      return out;
    };
    expect(await names("en", "Link an account")).toEqual(["Google", "Apple", "Telegram", "Yandex ID", "VK ID"]);
    expect(await names("ru", "Привязать кабинет")).toEqual(["Яндекс ID", "VK ID", "Telegram", "Google", "Apple"]);
  });
});
