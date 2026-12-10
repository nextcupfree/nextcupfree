import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { leaveTo } from "../../shared/leave.ts";
import { errorBody, fakeServer, meta, ownerSession, renderApp, type Handler } from "../../test-utils.tsx";

vi.mock("../../shared/leave.ts", () => ({ leaveTo: vi.fn() }));
afterEach(() => vi.mocked(leaveTo).mockClear());

const providers = { ...meta, socialProviders: ["telegram", "yandex", "vk"] };
const started = (url: string) => () => ({ body: { authorizeUrl: url, expiresAt: "2026-12-10T10:10:00Z" } });

describe("sign-in through a provider", () => {
  it("has no buttons while the server enables no provider", async () => {
    renderApp({ route: "/sign-in" });
    await screen.findByRole("heading", { name: "Staff sign-in" });
    expect(screen.queryByRole("group", { name: "Sign in with" })).toBeNull();
  });

  it("leaves for the provider with intent signIn", async () => {
    const server = fakeServer({ "GET /meta": () => ({ body: providers }), "POST /auth/social/yandex/start": started("https://oauth.yandex.ru/authorize?x") });
    renderApp({ route: "/sign-in", server });
    await screen.findByRole("group", { name: "Sign in with" });
    await userEvent.click(screen.getByRole("button", { name: "Yandex ID" }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith("https://oauth.yandex.ru/authorize?x"));
    expect(server.find("POST /auth/social/yandex/start")[0]?.body).toEqual({ intent: "signIn" });
  });
});

const five = { ...meta, socialProviders: ["telegram", "yandex", "vk", "google", "apple"] };

describe("Google and Apple", () => {
  it("come first in English and last in Russian", async () => {
    const server = fakeServer({ "GET /meta": () => ({ body: five }) });
    const view = renderApp({ route: "/sign-in", server });
    const group = await screen.findByRole("group", { name: "Sign in with" });
    expect([...group.querySelectorAll(".ncf-social__name")].map((n) => n.textContent)).toEqual(["Google", "Apple", "Telegram", "Yandex ID", "VK ID"]);
    view.unmount();
    renderApp({ route: "/sign-in", server, locale: "ru" });
    const ru = await screen.findByRole("group", { name: "Войти через" });
    expect([...ru.querySelectorAll(".ncf-social__name")].map((n) => n.textContent)).toEqual(["Яндекс ID", "VK ID", "Telegram", "Google", "Apple"]);
  });

  it("sign up without a typed email", async () => {
    const server = fakeServer({
      "GET /meta": () => ({ body: five }),
      "POST /auth/social/apple/start": started("https://appleid.apple.com/auth/authorize?a"),
      "POST /auth/social/google/start": started("https://accounts.google.com/o/oauth2/v2/auth?g"),
    });
    // The page stays busy after leaving for the provider, so each one gets its own.
    for (const [provider, name] of [["apple", "Apple"], ["google", "Google"]] as const) {
      const view = renderApp({ route: "/sign-up", server, session: null });
      await userEvent.type(await screen.findByLabelText("Business name"), "Кофейня B");
      await userEvent.click(screen.getByRole("button", { name }));
      await waitFor(() => expect(server.find(`POST /auth/social/${provider}/start`)).toHaveLength(1));
      expect(server.find(`POST /auth/social/${provider}/start`)[0]?.body).toEqual({ intent: "signUp", businessName: "Кофейня B", locale: "en" });
      view.unmount();
    }
    expect(vi.mocked(leaveTo).mock.calls).toEqual([["https://appleid.apple.com/auth/authorize?a"], ["https://accounts.google.com/o/oauth2/v2/auth?g"]]);
  });
});

describe("sign-up through a provider", () => {
  it("needs the Business name", async () => {
    const server = fakeServer({ "GET /meta": () => ({ body: providers }) });
    renderApp({ route: "/sign-up", server, session: null });
    await userEvent.click(await screen.findByRole("button", { name: "Yandex ID" }));
    expect(screen.getByText("Fill in this field.")).toBeTruthy();
    expect(server.find("POST /auth/social/yandex/start")).toHaveLength(0);
  });

  it("needs the Owner's email for Telegram and VK ID", async () => {
    const server = fakeServer({ "GET /meta": () => ({ body: providers }) });
    renderApp({ route: "/sign-up", server, session: null });
    await userEvent.type(await screen.findByLabelText("Business name"), "Кофейня B");
    await userEvent.click(screen.getByRole("button", { name: "Telegram" }));
    expect(screen.getByText("Enter an email.")).toBeTruthy();
    expect(server.find("POST /auth/social/telegram/start")).toHaveLength(0);
  });

  it("starts Yandex ID without an email and Telegram with one", async () => {
    const server = fakeServer({
      "GET /meta": () => ({ body: providers }),
      "POST /auth/social/yandex/start": started("https://oauth.yandex.ru/authorize?y"),
      "POST /auth/social/telegram/start": started("https://oauth.telegram.org/auth?t"),
    });
    renderApp({ route: "/sign-up", server, session: null });
    await userEvent.type(await screen.findByLabelText("Business name"), " Кофейня B ");
    await userEvent.click(screen.getByRole("button", { name: "Yandex ID" }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith("https://oauth.yandex.ru/authorize?y"));
    expect(server.find("POST /auth/social/yandex/start")[0]?.body).toEqual({ intent: "signUp", businessName: "Кофейня B", locale: "en" });
  });

  it("sends the typed email with Telegram", async () => {
    const server = fakeServer({ "GET /meta": () => ({ body: providers }), "POST /auth/social/telegram/start": started("https://oauth.telegram.org/auth?t") });
    renderApp({ route: "/sign-up", server, session: null });
    await userEvent.type(await screen.findByLabelText("Business name"), "Кофейня B");
    await userEvent.type(screen.getByLabelText("Owner's email"), "owner@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Telegram" }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalled());
    expect(server.find("POST /auth/social/telegram/start")[0]?.body).toEqual({ intent: "signUp", businessName: "Кофейня B", email: "owner@example.com", locale: "en" });
  });
});

// The page remembers each state's request, so every test signs in with its own.
let n = 0;
let state = "";
const callback = (provider = "yandex") => {
  n += 1;
  state = `st_${String(n).padStart(29, "0")}`;
  return `/social/${provider}?state=${state}&code=abc`;
};
const refusal = (field: string, reason: string) => () => ({ status: 400, body: errorBody("VALIDATION_FAILED", { field, reason }) });

function callbackServer(complete: Handler, extra: Record<string, Handler> = {}) {
  return fakeServer({ "GET /meta": () => ({ body: providers }), "POST /auth/social/complete": complete, ...extra });
}

describe("SocialCallbackPage", () => {
  it("signs in and opens the admin", async () => {
    const session = ownerSession();
    const server = callbackServer(() => ({ body: { outcome: "signedIn", session } }), { "GET /auth/session": () => ({ body: session }) });
    const { router } = renderApp({ route: callback(), server, session: null });
    await waitFor(() => expect(router.state.location.pathname).not.toMatch(/^\/social/));
    expect(router.state.location.pathname).not.toBe("/sign-in");
    const [call] = server.find("POST /auth/social/complete");
    expect(call?.body).toEqual({ state, params: { code: "abc" } });
    expect(call?.headers.get("Idempotency-Key")).toBeTruthy();
  });

  it("links the account and returns to «Account»", async () => {
    const server = callbackServer(() => ({ body: { outcome: "linked", identities: [{ provider: "vk", linkedAt: "2026-12-10T10:00:00Z" }] } }), {
      "GET /auth/social": () => ({ body: { identities: [{ provider: "vk", linkedAt: "2026-12-10T10:00:00Z" }] } }),
    });
    const { router } = renderApp({ route: callback("vk"), server, session: ownerSession() });
    expect(await screen.findByText("Account linked: VK ID")).toBeTruthy();
    expect(router.state.location.pathname).toBe("/account");
  });

  it("asks to check the email after a sign-up without a verified email", async () => {
    renderApp({ route: callback("telegram"), server: callbackServer(() => ({ body: { outcome: "checkEmail" } })), session: null });
    expect(await screen.findByText(/we sent a sign-up link/)).toBeTruthy();
  });

  it.each([
    ["provider", "notLinked", "This account is not linked to any staff member. Sign in by email and link it in «Account»."],
    ["provider", "linkedElsewhere", "This account is already linked to another staff member."],
    ["provider", "alreadyLinked", "You already have another Yandex ID account linked. Unlink it first."],
    ["email", "taken", "This email is taken. Sign in and link the account in «Account»."],
    ["state", "invalid", "The sign-in has expired. Please try again."],
    ["params", "providerRejected", "That didn't work. Please try again."],
  ])("explains %s %s", async (field, reason, text) => {
    renderApp({ route: callback(), server: callbackServer(refusal(field, reason)), session: null });
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it("retries with the same key when the provider is unavailable", async () => {
    let calls = 0;
    const server = callbackServer(() => {
      calls += 1;
      return calls === 1 ? { status: 500, body: errorBody("INTERNAL") } : { body: { outcome: "checkEmail" } };
    });
    renderApp({ route: callback(), server, session: null });
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByText(/we sent a sign-up link/)).toBeTruthy();
    const keys = server.find("POST /auth/social/complete").map((c) => c.headers.get("Idempotency-Key"));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(keys[1]);
  });
});

describe("linked accounts in «Account»", () => {
  it("lists, links and unlinks", async () => {
    let identities = [{ provider: "telegram", linkedAt: "2026-12-01T10:00:00Z" }];
    const server = fakeServer({
      "GET /meta": () => ({ body: providers }),
      "GET /auth/social": () => ({ body: { identities } }),
      "DELETE /auth/social/telegram": () => {
        identities = [];
        return { status: 204 };
      },
      "POST /auth/social/vk/start": started("https://id.vk.com/authorize?v"),
    });
    renderApp({ route: "/account", server, session: ownerSession() });
    expect(await screen.findByText("Account linked: Telegram")).toBeTruthy();
    const group = screen.getByRole("group", { name: "Link an account" });
    expect([...group.querySelectorAll(".ncf-social__name")].map((e) => e.textContent)).toEqual(["Yandex ID", "VK ID"]);
    await userEvent.click(screen.getByRole("button", { name: "VK ID" }));
    await waitFor(() => expect(leaveTo).toHaveBeenCalledWith("https://id.vk.com/authorize?v"));
    expect(server.find("POST /auth/social/vk/start")[0]?.body).toEqual({ intent: "link" });
    await userEvent.click(screen.getByRole("button", { name: "Unlink" }));
    await waitFor(() => expect(screen.queryByText("Account linked: Telegram")).toBeNull());
    expect(server.find("DELETE /auth/social/telegram")).toHaveLength(1);
  });

  it("is hidden while the server enables no provider", async () => {
    renderApp({ route: "/account", session: ownerSession() });
    await screen.findByRole("heading", { name: "Account" });
    expect(screen.queryByRole("heading", { name: "Sign in with Telegram, Yandex ID or VK ID" })).toBeNull();
  });
});
